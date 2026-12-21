import { createFormHook } from "@tanstack/react-form";
import { CheckboxField } from "#/components/forms/checkbox-field";
import { NumberField } from "#/components/forms/number-field";
import { TextField } from "#/components/forms/text-field";
import { fieldContext, formContext } from "./form-context";

export const { useAppForm, withForm, withFieldGroup } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    CheckboxField,
    NumberField,
    TextField,
  },
  formComponents: {},
});
