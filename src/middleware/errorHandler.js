/**
 * Wrapper Express pour capturer automatiquement les erreurs async et les transmettre à errorHandler.
 */
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Erreur métier HTTP explicite (utilisée par les services / contrôleurs).
 */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/**
 * Middleware global de gestion d'erreurs Express.
 */
export function errorHandler(err, _req, res, _next) {
  const status = err?.status || err?.statusCode || 500;
  const message = err?.message || 'Erreur interne du serveur';
  if (status >= 500) {
    console.error('[API ERROR]', err);
  }
  res.status(status).json({ error: message });
}
