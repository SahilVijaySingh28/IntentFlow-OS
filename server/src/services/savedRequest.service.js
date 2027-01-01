import User from '../models/User.js'
import { containsCustomerContact } from '../engine/customerIntent.js'
import AppError from '../utils/AppError.js'

const limit = 25
const owner = (userId) => ({ _id: userId, isActive: true })

async function readList(query) {
  const user = await query.select('savedRequests').lean()
  if (!user) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Sign in again to access saved requests.')
  return {
    limit,
    requests: (user.savedRequests ?? []).map(({ _id, objective }) => ({ id: String(_id), objective })),
  }
}

export function listRequests(userId) {
  return readList(User.findOne(owner(userId)))
}

export async function saveRequest(userId, objective) {
  if (containsCustomerContact(objective)) {
    throw new AppError(400, 'SAVED_REQUEST_CONTACT', 'Remove email addresses and phone numbers before saving.')
  }
  // The same atomic write checks capacity and uniqueness, including concurrent tabs.
  const result = await User.updateOne(
    {
      ...owner(userId),
      'savedRequests.objective': { $ne: objective },
      [`savedRequests.${limit - 1}`]: { $exists: false },
    },
    {
      $push: { savedRequests: { $each: [{ objective }], $position: 0 } },
    },
    { runValidators: true },
  )
  const list = await listRequests(userId)
  if (!result.matchedCount && !list.requests.some((item) => item.objective === objective)) {
    throw new AppError(
      409,
      'SAVED_REQUEST_LIMIT',
      `You can save up to ${limit} requests. Remove one to make room.`,
    )
  }
  return list
}

export function removeRequest(userId, id) {
  return readList(
    User.findOneAndUpdate(
      owner(userId),
      {
        $pull: { savedRequests: { _id: id } },
      },
      { returnDocument: 'after' },
    ),
  )
}
