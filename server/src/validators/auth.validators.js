import { z } from 'zod'

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(72),
}).strict()

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(72),
}).strict()

export const profileSchema = registerSchema.pick({ name: true })
export const passwordSchema = z.object({
  currentPassword: loginSchema.shape.password,
  newPassword: registerSchema.shape.password,
}).strict()
export const sessionParams = z.object({ id: z.uuid() }).strict()
export const forgotSchema = loginSchema.pick({ email: true })
export const resetSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  newPassword: registerSchema.shape.password,
}).strict()
