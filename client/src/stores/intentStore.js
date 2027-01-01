import { create } from 'zustand'
import { interpretIntent } from '../services/intent.service.js'
import { getApiError } from '../services/api.js'

export const useIntentStore = create((set, get) => ({
  objective: '',
  reused: false,
  reuse: (objective) => set({ objective, reused: true }),
  finishReuse: () => set({ reused: false }),
  result: null,
  loading: false,
  error: null,
  controller: null,
  setObjective: (objective) => set({ objective }),
  clear: () => {
    get().controller?.abort()
    set({ objective:'', reused:false, result:null, loading:false, error:null, controller:null })
  },
  submit: async (context) => {
    const objective = get().objective.trim()
    if (!objective || get().loading) return
    get().controller?.abort()
    const controller = new AbortController()
    set({ loading:true, error:null, result:null, controller })
    try {
      const result = await interpretIntent(objective, context, controller.signal)
      if (get().controller !== controller) return null
      set({ result, loading:false, controller:null })
      return result
    } catch (error) {
      if (error?.code === 'ERR_CANCELED' || get().controller !== controller) return null
      set({ error:getApiError(error), loading:false, controller:null })
      return null
    }
  },
}))
