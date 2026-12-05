export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly fields?: Record<string, string>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    fields?: Record<string, string>
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
  }
}

export function validationError(message: string, fields?: Record<string, string>): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, fields);
}

export function unauthenticatedError(message = 'Authentication required. Please sign in.'): AppError {
  return new AppError(401, 'UNAUTHENTICATED', message);
}

export function forbiddenError(code = 'FORBIDDEN', message = 'You do not have permission for this action.'): AppError {
  return new AppError(403, code, message);
}

export function notFoundError(message = 'Record not found.'): AppError {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflictError(message: string, fields?: Record<string, string>): AppError {
  return new AppError(409, 'CONFLICT', message, fields);
}
