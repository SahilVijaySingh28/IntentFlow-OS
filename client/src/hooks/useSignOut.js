import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuthStore } from '../stores/authStore.js'

export function useSignOut() {
  const end = useAuthStore((state) => state.signOut)
  const [signingOut, setSigningOut] = useState(false)
  const navigate = useNavigate()
  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    const result = await end()
    setSigningOut(false)
    if (!result) return
    if (result.localOnly) {
      toast.error(
        'Signed out here. The server could not confirm sign-out. You can end this session from another device.',
      )
    } else toast.success('Signed out')
    navigate('/login', { replace: true })
  }
  return { signOut, signingOut }
}
