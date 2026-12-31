import { ValueTransformer } from 'typeorm';

/** Postgres `numeric` columns come back as strings; expose them as JS numbers. */
export const numericTransformer: ValueTransformer = {
  to: (value?: number | null) => value,
  from: (value?: string | null) => (value === null || value === undefined ? value : Number(value)),
};
