import * as React from "react";
import { createPortal } from "react-dom";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { useRelayEnvironment } from "relay-hooks";
import { commitMutation } from "relay-runtime";
import graphql from "babel-plugin-relay/macro";
import { generateSHA256FileHash } from "../crypto";
import {
  tokenImageUpload_RequestTokenImageUploadMutation,
  tokenImageUpload_RequestTokenImageUploadMutationResponse,
} from "./__generated__/tokenImageUpload_RequestTokenImageUploadMutation.graphql";
import {
  tokenImageUpload_TokenImageCreateMutation,
  tokenImageUpload_TokenImageCreateMutationResponse,
} from "./__generated__/tokenImageUpload_TokenImageCreateMutation.graphql";
import { TokenImageCropper } from "./token-image-cropper";
import { useAccessToken } from "../hooks/use-access-token";
import { useErrorToast } from "../hooks/use-error-toast";

const RequestTokenImageUploadMutation = graphql`
  mutation tokenImageUpload_RequestTokenImageUploadMutation(
    $input: RequestTokenImageUploadInput!
  ) {
    requestTokenImageUpload(input: $input) {
      __typename
      ... on RequestTokenImageUploadDuplicate {
        tokenImage {
          id
          title
          url
        }
      }
      ... on RequestTokenImageUploadUrl {
        uploadUrl
      }
    }
  }
`;

const TokenImageCreateMutation = graphql`
  mutation tokenImageUpload_TokenImageCreateMutation(
    $input: TokenImageCreateInput!
    $connections: [ID!]!
  ) {
    tokenImageCreate(input: $input) {
      __typename
      ... on TokenImageCreateSuccess {
        createdTokenImage
          @prependNode(
            connections: $connections
            edgeTypeName: "TokenImageEdge"
          ) {
          id
          title
          url
        }
      }
      ... on TokenImageCreateError {
        reason
      }
    }
  }
`;

/**
 * Hook for creating TokenImage from a File with cropping etc.
 */
export const useTokenImageUpload = () => {
  const [cropTokenImageState, setCropTokenImageState] = React.useState<{
    imageUrl: string;
    fileName: string;
    sourceImageHash: string;
    onConfirm: (
      params:
        | {
            type: "File";
            file: File;
            title: string;
          }
        | {
            type: "TokenImage";
            tokenImageId: string;
          }
    ) => unknown;
    onClose: () => void;
  } | null>(null);

  const objectUrlCleanupRef = React.useRef<null | (() => void)>(null);
  React.useEffect(
    () => () => {
      objectUrlCleanupRef.current?.();
    },
    []
  );

  const environment = useRelayEnvironment();
  const accessToken = useAccessToken();
  const showError = useErrorToast();

  const showCropper = (
    file: File,
    connections: Array<string>,
    onSelect?: (tokenImageId: { tokenImageId: string }) => void
  ) => {
    if (!file?.type.match(/image/)) {
      return;
    }

    const uploadFile = async (
      fileHash: string,
      file: File,
      title: string,
      sourceFileHash: string | null
    ) => {
      let tokenImageId: string;

      const { requestTokenImageUpload } =
        await new Promise<tokenImageUpload_RequestTokenImageUploadMutationResponse>(
          (resolve, reject) =>
            commitMutation<tokenImageUpload_RequestTokenImageUploadMutation>(
              environment,
              {
                mutation: RequestTokenImageUploadMutation,
                variables: {
                  input: {
                    sha256: fileHash,
                    extension: "webp",
                  },
                },
                onCompleted: resolve,
                onError: reject,
              }
            )
        );

      if (requestTokenImageUpload.__typename === "RequestTokenImageUploadUrl") {
        const res = await fetch(requestTokenImageUpload.uploadUrl, {
          method: "PUT",
          body: file,
          headers: accessToken
            ? { Authorization: `Bearer ${accessToken}` }
            : undefined,
        });
        if (res.status !== 200) {
          const body = await res.text();
          throw new Error(
            "Received invalid response code: " + res.status + "\n\n" + body
          );
        }
        const { tokenImageCreate } =
          await new Promise<tokenImageUpload_TokenImageCreateMutationResponse>(
            (resolve, reject) =>
              commitMutation<tokenImageUpload_TokenImageCreateMutation>(
                environment,
                {
                  mutation: TokenImageCreateMutation,
                  variables: {
                    input: {
                      title,
                      sha256: fileHash,
                      sourceSha256: sourceFileHash,
                    },
                    connections,
                  },
                  onCompleted: resolve,
                  onError: reject,
                }
              )
          );

        if (tokenImageCreate.__typename !== "TokenImageCreateSuccess") {
          throw new Error("Unexpected response.");
        }
        tokenImageId = tokenImageCreate.createdTokenImage.id;
      } else if (
        requestTokenImageUpload.__typename !==
        "RequestTokenImageUploadDuplicate"
      ) {
        throw new Error("Unexpected case.");
      } else {
        tokenImageId = requestTokenImageUpload.tokenImage.id;
      }
      onSelect?.({ tokenImageId });
    };

    objectUrlCleanupRef.current?.();
    const objectUrl = window.URL.createObjectURL(file);
    objectUrlCleanupRef.current = () => window.URL.revokeObjectURL(objectUrl);

    const fileName = file.name.substring(0, file.name.lastIndexOf("."));

    generateSHA256FileHash(file)
      .then(async (sourceImageHash) => {
        setCropTokenImageState({
          imageUrl: objectUrl,
          fileName,
          sourceImageHash,
          onConfirm: (params) => {
            if (params.type === "File") {
              const { file, title } = params;
              generateSHA256FileHash(file)
                .then((hash) => uploadFile(hash, file, title, sourceImageHash))
                .catch(showError("Le portrait n'a pas pu être envoyé."));
            }
            if (params.type === "TokenImage") {
              onSelect?.(params);
            }
            setCropTokenImageState(null);
            objectUrlCleanupRef.current?.();
          },
          onClose: () => {
            setCropTokenImageState(null);
            objectUrlCleanupRef.current?.();
          },
        });
      })
      .catch(showError("Cette image n'a pas pu être lue."));
  };

  return [
    cropTokenImageState === null
      ? null
      : createPortal(
          <CropperDialog close={cropTokenImageState.onClose}>
            <React.Suspense fallback={null}>
              <TokenImageCropper
                key={cropTokenImageState.imageUrl}
                imageUrl={cropTokenImageState.imageUrl}
                initialImageTitle={cropTokenImageState.fileName}
                sourceImageHash={cropTokenImageState.sourceImageHash}
                onConfirm={cropTokenImageState.onConfirm}
                onClose={cropTokenImageState.onClose}
              />
            </React.Suspense>
          </CropperDialog>,
          document.getElementById("modal")!
        ),
    showCropper,
  ] as const;
};

const CropperDialog: React.FC<{ close: () => void }> = (props) => {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => ref.current?.focus(), []);
  return (
    <CropperLayer
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="Cadrer le portrait"
      // la fenêtre qui l'a ouvert reste ouverte derrière
      onMouseDown={(ev) => ev.stopPropagation()}
      onClick={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.key === "Escape") props.close();
      }}
    >
      {props.children}
    </CropperLayer>
  );
};

/**
 * Tout l'écran : dans une petite fenêtre, les réglages couvriraient l'image.
 */
const CropperLayer = styled.div`
  position: fixed;
  inset: 0;
  z-index: 400;
  outline: none;
  background: ${ds.colors.bg};
  font-family: ${ds.font.sans};
`;
