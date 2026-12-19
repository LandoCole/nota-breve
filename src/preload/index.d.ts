import type { VoteApi } from '../shared/types'

declare global {
  interface Window {
    vote: VoteApi
  }
}
