import mongoose from 'mongoose'
import Workflow from '../models/Workflow.js'
import User from '../models/User.js'
import { liveSession } from './session.service.js'
import AppError from '../utils/AppError.js'

const TERMINAL = new Set(['completed', 'failed', 'partially_completed', 'cancelled', 'uncertain'])
const activeByUser = new Map()
let activeTotal = 0

export async function streamWorkflowProgress(request, response, next) {
  try {
    const { id } = request.params
    if (!request.auth.permissions.includes('workflows:read_own') && !request.auth.permissions.includes('workflows:read_all')) {
      throw new AppError(403, 'FORBIDDEN', 'Workflow read permission is required.')
    }
    if (!mongoose.Types.ObjectId.isValid(id)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workflow identifier.')
    const owner = { _id: id, userId: request.auth.userId }
    const initial = await Workflow.findOne(owner).select('status completedSteps failedSteps currentStepId updatedAt __v').lean()
    if (!initial) throw new AppError(404, 'WORKFLOW_NOT_FOUND', 'The requested workflow does not exist.')
    const userId = request.auth.userId
    if (activeTotal >= 100 || (activeByUser.get(userId) || 0) >= 3) throw new AppError(429, 'STREAM_LIMIT', 'Too many active workflow subscriptions.')
    activeTotal += 1
    activeByUser.set(userId, (activeByUser.get(userId) || 0) + 1)
    response.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    response.flushHeaders()
    let closed = false, busy = false
    let last = ''
    const close = () => {
      if (closed) return
      closed = true
      clearInterval(timer)
      clearTimeout(lifetime)
      activeTotal -= 1
      const remaining = (activeByUser.get(userId) || 1) - 1
      if (remaining) activeByUser.set(userId, remaining)
      else activeByUser.delete(userId)
      response.end()
    }
    const send = (workflow) => {
      const event = { status: workflow.status, completedSteps: workflow.completedSteps, failedSteps: workflow.failedSteps,
        currentStepId: workflow.currentStepId || null, updatedAt: workflow.updatedAt, version: workflow.__v }
      const signature = JSON.stringify(event)
      if (signature !== last) {
        response.write(`event: changed\ndata: ${signature}\n\n`)
        last = signature
      } else response.write(': keepalive\n\n')
      if (TERMINAL.has(workflow.status)) close()
    }
    const poll = async () => {
      if (closed || busy) return
      busy = true
      try {
        const user = await User.findOne(liveSession(userId, request.auth.sessionId)).select('authVersion').lean()
        if (!user || (user.authVersion ?? 0) !== request.auth.authVersion) return close()
        const workflow = await Workflow.findOne(owner).select('status completedSteps failedSteps currentStepId updatedAt __v').lean()
        if (!workflow) close()
        else send(workflow)
      } catch { close() }
      finally { busy = false }
    }
    const timer = setInterval(poll, 2_000)
    const lifetime = setTimeout(close, 5 * 60_000)
    response.on('close', close)
    send(initial)
  } catch (error) { next(error) }
}
