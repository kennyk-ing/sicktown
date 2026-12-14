import { createFormHook } from "@tanstack/react-form";
import { TextField } from "#/components/forms/text-field";
import { fieldContext, formContext } from "./form-context";

export const { useAppForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    TextField,
  },
  formComponents: {},
});
