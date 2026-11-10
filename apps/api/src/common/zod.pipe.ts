import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

/**
 * Validates and parses a request payload with a Zod schema.
 * Usage: `@Body(new ZodPipe(schema)) body: z.infer<typeof schema>`.
 * Unknown keys are stripped by the schemas themselves (z.object default).
 */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) {
      throw new BadRequestException({
        message: 'Request validation failed',
        issues: result.error.issues.map((i) => ({ code: 'invalid_input', severity: 'error', field: i.path.join('.'), message: i.message })),
      });
    }
    return result.data;
  }
}
