import { config } from '../config/env.js'
import { registerUser, loginUser, getCurrentUser } from '../services/auth.service.js'

export async function register(request, response, next) {
  try {
    const user = await registerUser(request.body, config)
    response.set('Cache-Control', 'no-store')
    response.status(201).json({ success: true, message: 'Registration successful', data: { user } })
  } catch (error) {
    next(error)
  }
}

export async function login(request, response, next) {
  try {
    const result = await loginUser(request.body, config, request.get('user-agent'))
    response.set('Cache-Control', 'no-store')
    response.status(200).json({
      success: true,
      message: 'Login successful',
      data: result,
    })
  } catch (error) {
    next(error)
  }
}

export async function me(request, response, next) {
  try {
    const user = await getCurrentUser(request.auth.userId)
    response.set('Cache-Control', 'no-store')
    response.status(200).json({ success: true, data: { user } })
  } catch (error) {
    next(error)
  }
}
