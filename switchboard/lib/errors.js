// A bad request from the caller (400).
export class InputError extends Error {}

// The deployment is missing something only the owner can add (503).
export class ConfigError extends Error {}
