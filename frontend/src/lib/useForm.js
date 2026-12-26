'use client';

// CONCEPT: Form validation (behaviour)
import { useRef, useState } from 'react';
import { z } from 'zod';

const check = (schema, values) => {
  const result = schema.safeParse(values);
  return { data: result.data, errors: result.success ? {} : z.flattenError(result.error).fieldErrors };
};

export function useForm(schema, initialValues) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({}); // { fieldName: message }
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef(null);

  const checkField = (name, nextValues) => {
    const message = check(schema, nextValues).errors[name]?.[0];
    setErrors((old) => ({ ...old, [name]: message }));
  };

  function setValue(name, value) {
    const next = { ...values, [name]: value };
    setValues(next);
    if (errors[name]) checkField(name, next); // the message disappears as soon as the field is fixed
  }

  function showErrors(fieldErrors) {
    const first = Object.fromEntries(Object.entries(fieldErrors).map(([name, messages]) => [name, messages[0]]));
    setErrors(first);
    // Move the keyboard focus to the first wrong field, in the order of the page
    [...formRef.current.elements].find((element) => first[element.name])?.focus();
  }

  const handleSubmit = (onValid) => async (event) => {
    event.preventDefault();
    if (submitting) return;
    setFormError('');
    const { data, errors: found } = check(schema, values);
    if (!data) {
      showErrors(found);
      return;
    }
    setSubmitting(true);
    try {
      await onValid(data);
    } catch (err) {
      setFormError(err.message);
      if (Object.keys(err.fields ?? {}).length) showErrors(err.fields); // errors found by the backend
    } finally {
      setSubmitting(false);
    }
  };

  // Everything one input needs, including what a screen reader reads out
  const field = (name) => ({
    id: name,
    name,
    value: values[name],
    onChange: (event) => setValue(name, event.target.value),
    onBlur: () => { if (values[name] !== '') checkField(name, values); }, // no error for a field that is still empty
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });

  return { values, errors, formError, submitting, formRef, setValue, handleSubmit, field };
}
