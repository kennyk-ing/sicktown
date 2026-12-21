import { createFormHook } from "@tanstack/react-form";
import { NumberField } from "#/components/forms/number-field";
import { TextField } from "#/components/forms/text-field";
import { fieldContext, formContext } from "./form-context";

export const { useAppForm, withForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    NumberField,
    TextField,
  },
  formComponents: {},
});
