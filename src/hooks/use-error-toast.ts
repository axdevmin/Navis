import * as React from "react";
import { useToast } from "@chakra-ui/react";

/** `mutate(…).catch(showError("Ce qui n'a pas marché."))` */
export const useErrorToast = () => {
  const showToast = useToast();
  return React.useCallback(
    (title: string) => (error: unknown) => {
      console.error(error);
      showToast({
        title,
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "top",
      });
    },
    [showToast]
  );
};
