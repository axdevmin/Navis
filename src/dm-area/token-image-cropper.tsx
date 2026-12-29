import * as React from "react";
import styled from "@emotion/styled/macro";
import { useQuery } from "relay-hooks";
import type { Area } from "react-easy-crop/types";
import useMeasure from "react-use-measure";
import {
  Button,
  FormControl,
  Slider,
  SliderFilledTrack,
  SliderThumb,
  SliderTrack,
  Stack,
  Text,
  FormLabel,
  Input,
} from "@chakra-ui/react";
import { loose } from "../chakra-loose";

const ButtonLoose = loose(Button);
const FormControlLoose = loose(FormControl);
const SliderLoose = loose(Slider);
const SliderFilledTrackLoose = loose(SliderFilledTrack);
const SliderThumbLoose = loose(SliderThumb);
const SliderTrackLoose = loose(SliderTrack);
const StackLoose = loose(Stack);
const TextLoose = loose(Text);
const FormLabelLoose = loose(FormLabel);
const InputLoose = loose(Input);
import graphql from "babel-plugin-relay/macro";
import { loadImage } from "../util";
import { ds } from "../design-system";
import { tokenImageCropper_TokenLibraryImagesQuery } from "./__generated__/tokenImageCropper_TokenLibraryImagesQuery.graphql";
import { useStaticRef } from "../hooks/use-static-ref";
import { useWindowDimensions } from "../hooks/use-window-dimensions";
import type CropperType from "react-easy-crop";

const TokenLibraryImagesQuery = graphql`
  query tokenImageCropper_TokenLibraryImagesQuery($sourceImageSha256: String!) {
    tokenImages(first: 20, sourceImageSha256: $sourceImageSha256) {
      edges {
        node {
          id
          title
          url
        }
      }
    }
  }
`;

export const TokenImageCropper = (props: {
  imageUrl: string;
  initialImageTitle: string;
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
}): React.ReactElement => {
  const [crop, setCrop] = React.useState({ x: 0, y: 0 });
  const [zoom, setZoom] = React.useState(1);
  const [rotation, setRotation] = React.useState(0);
  const [croppedAreaPixels, setCroppedAreaPixels] = React.useState<Area | null>(
    null
  );
  const [title, setTitle] = React.useState(props.initialImageTitle);
  const data = useQuery<tokenImageCropper_TokenLibraryImagesQuery>(
    TokenLibraryImagesQuery,
    useStaticRef(() => ({
      sourceImageSha256: props.sourceImageHash,
    }))
  );

  const windowDimensions = useWindowDimensions();
  const [imageDimensions, setImageDimensions] = React.useState<{
    width: number;
    height: number;
  } | null>(null);

  const [ref, bounds] = useMeasure();
  const cropperRef = React.useRef<CropperType | null>();

  const [cropSize, setCropSize] = React.useState<null | {
    width: number;
    height: number;
    minZoom: number;
    maxZoom: number;
  }>(null);

  React.useEffect(() => {
    if (!cropperRef.current?.imageRef || bounds.height === 0) {
      return;
    }

    const imageDimensions = {
      width: cropperRef.current.imageRef.width,
      height: cropperRef.current.imageRef.height,
    };

    let ratio = imageDimensions.width / imageDimensions.height;
    let width = imageDimensions.width;
    let height = imageDimensions.height;

    const minBoundSide = Math.min(bounds.width - 30, bounds.height - 30);

    let sideLength = Math.min(minBoundSide, width);

    let minZoom = sideLength / imageDimensions.width;

    if (ratio > 1) {
      sideLength = Math.min(minBoundSide, height);
      minZoom = sideLength / imageDimensions.height;
    }

    let maxZoom = (imageDimensions.width * 4) / sideLength;
    setCropSize({ height: sideLength, width: sideLength, minZoom, maxZoom });
    setZoom((zoom) => {
      if (zoom < minZoom) {
        return minZoom;
      }
      if (zoom > maxZoom) {
        return maxZoom;
      }
      return zoom;
    });
  }, [windowDimensions, imageDimensions, bounds]);

  const previous = data.data?.tokenImages?.edges ?? [];

  return (
    <Layout>
      <CropArea ref={ref}>
        <Cropper
          // @ts-ignore
          ref={cropperRef}
          image={props.imageUrl}
          crop={crop}
          rotation={rotation}
          minZoom={cropSize?.minZoom ?? 1}
          maxZoom={cropSize?.maxZoom ?? 1}
          zoom={zoom}
          onRotationChange={(rotation) => {
            setRotation(rotation);
          }}
          onCropChange={setCrop}
          onCropComplete={(_, croppedAreaPixels) => {
            setCroppedAreaPixels(croppedAreaPixels);
          }}
          onZoomChange={setZoom}
          onMediaLoaded={({ width, height }) => {
            setImageDimensions({ width, height });
          }}
          cropSize={cropSize ?? undefined}
          style={{
            containerStyle: {
              height: bounds.height,
              width: bounds.width,
              overflow: "visible",
            },
          }}
        />
      </CropArea>
      <Side>
        <StackLoose spacing={4}>
          <TextLoose fontSize="small">
            Choisissez la partie de l'image à garder pour le token.
          </TextLoose>
          <FormControlLoose id="slider">
            <FormLabelLoose fontSize="small">Zoom</FormLabelLoose>
            <SliderLoose
              aria-label="Zoom"
              min={cropSize?.minZoom}
              max={cropSize?.maxZoom}
              step={0.01}
              value={zoom}
              onChange={(zoom: number) => setZoom(zoom)}
              size="sm"
            >
              <SliderTrackLoose>
                <SliderFilledTrackLoose />
              </SliderTrackLoose>
              <SliderThumbLoose />
            </SliderLoose>
          </FormControlLoose>
          <FormControlLoose id="rotation">
            <FormLabelLoose fontSize="small">Rotation</FormLabelLoose>
            <SliderLoose
              aria-label="Rotation"
              min={0}
              max={360}
              step={0.01}
              value={rotation}
              onChange={(rotation: number) => setRotation(rotation)}
              size="sm"
            >
              <SliderTrackLoose>
                <SliderFilledTrackLoose />
              </SliderTrackLoose>
              <SliderThumbLoose />
            </SliderLoose>
          </FormControlLoose>
          <FormControlLoose id="token-title">
            <FormLabelLoose fontSize="small">Nom</FormLabelLoose>
            <InputLoose
              value={title}
              onChange={(ev: React.ChangeEvent<HTMLInputElement>) =>
                setTitle(ev.target.value)
              }
              size="sm"
            />
          </FormControlLoose>
          <StackLoose
            spacing={4}
            direction="row"
            align="center"
            alignSelf="flex-end"
          >
            <ButtonLoose onClick={props.onClose} variant="ghost">
              Annuler
            </ButtonLoose>
            <ButtonLoose
              background={ds.colors.accent}
              color={ds.colors.onAccent}
              _hover={{ background: ds.colors.accentHover }}
              isDisabled={croppedAreaPixels === null}
              onClick={async () => {
                if (!croppedAreaPixels) {
                  return;
                }
                const file = await cropImage(
                  props.imageUrl,
                  croppedAreaPixels,
                  rotation
                );
                props.onConfirm({ type: "File", file, title });
              }}
            >
              Confirmer
            </ButtonLoose>
          </StackLoose>
        </StackLoose>
        {previous.length > 0 ? (
          <section>
            <h3>Déjà tirés de cette image</h3>
            <Previous>
              {previous.map(({ node }) => (
                <button
                  key={node.id}
                  type="button"
                  title={`Reprendre ${node.title}`}
                  aria-label={`Reprendre ${node.title}`}
                  onClick={() =>
                    props.onConfirm({
                      type: "TokenImage",
                      tokenImageId: node.id,
                    })
                  }
                >
                  <img src={node.url} alt="" />
                </button>
              ))}
            </Previous>
          </section>
        ) : null}
      </Side>
    </Layout>
  );
};

/** L'image d'un côté, les réglages de l'autre : rien ne couvre le cadre. */
const Layout = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  color: ${ds.colors.textPrimary};

  @media (max-width: 760px) {
    flex-direction: column;
  }
`;

const CropArea = styled.div`
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
`;

const Side = styled.div`
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 24px;
  width: 320px;
  padding: 20px;
  overflow-y: auto;
  border-left: 1px solid ${ds.colors.border};
  background: ${ds.colors.surface};

  h3 {
    margin: 0 0 8px;
    color: ${ds.colors.textSecondary};
    font-size: 13px;
    font-weight: 500;
  }

  @media (max-width: 760px) {
    width: 100%;
    max-height: 60%;
    border-top: 1px solid ${ds.colors.border};
    border-left: none;
  }
`;

const Previous = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  > button {
    width: 60px;
    height: 60px;
    padding: 0;
    overflow: hidden;
    border: 2px solid ${ds.colors.borderStrong};
    border-radius: 50%;
    background: transparent;
    cursor: pointer;

    &:hover {
      border-color: ${ds.colors.accent};
    }
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

const Cropper = React.lazy(() => import("react-easy-crop"));

const cropImage = async (imageUrl: string, crop: Area, rotation: number) => {
  const image = await loadImage(imageUrl).promise;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;

  const maxSize = Math.max(image.width, image.height);
  const safeArea = 2 * ((maxSize / 2) * Math.sqrt(2));

  // set each dimensions to double largest dimension to allow for a safe area for the
  // image to rotate in without being clipped by canvas context
  canvas.width = safeArea;
  canvas.height = safeArea;

  // translate canvas context to a central location on image to allow rotating around the center.
  ctx.translate(safeArea / 2, safeArea / 2);
  ctx.rotate(degreeToRadian(rotation));
  ctx.translate(-safeArea / 2, -safeArea / 2);

  ctx.drawImage(
    image,
    safeArea / 2 - image.width * 0.5,
    safeArea / 2 - image.height * 0.5
  );
  const data = ctx.getImageData(0, 0, safeArea, safeArea);

  // set canvas width to final desired crop size - this will clear existing context
  canvas.width = crop.width;
  canvas.height = crop.height;

  // paste generated rotate image with correct offsets for x,y crop values.
  ctx.putImageData(
    data,
    Math.round(0 - safeArea / 2 + image.width * 0.5 - crop.x),
    Math.round(0 - safeArea / 2 + image.height * 0.5 - crop.y)
  );

  return await new Promise<File>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        return reject(new Error("Unexpected error."));
      }
      resolve(new File([blob], "image.webp"));
    }, "image/webp");
  });
};

const degreeToRadian = (degree: number) => (degree * Math.PI) / 180;
