import AppError from '../utils/AppError.js'

export function validateRequest(schema, source = 'body') {
  return (request, _response, next) => {
    const parsed = schema.safeParse(request[source])
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path.join('.')).filter(Boolean)
      return next(new AppError(400, 'VALIDATION_ERROR', 'The request contains invalid fields.', { fields }))
    }
    if (source === 'params') request.validatedParams = parsed.data
    else if (source === 'query') request.validatedQuery = parsed.data
    else request[source] = parsed.data
    next()
  }
}
