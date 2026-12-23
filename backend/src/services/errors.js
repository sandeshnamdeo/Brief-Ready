export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export class InvalidAIOutputError extends Error {
  constructor() {
    super('The AI response did not match the required format.');
    this.name = 'InvalidAIOutputError';
  }
}
