export interface ApiKeys {
  phantombuster: string
  apollo: string
  millionverifier: string
  instantly: string
}

export interface Engager {
  fullName: string
  firstName: string
  lastName: string
  linkedinUrl: string
  headline: string
  company: string
}

export interface EnrichedContact extends Engager {
  email: string
  title: string
  emailFound: boolean
}

export interface VerifiedContact extends EnrichedContact {
  verificationStatus: 'valid' | 'invalid' | 'risky' | 'unknown'
}

export type StepStatus = 'pending' | 'running' | 'done' | 'error'

export interface Progress {
  current: number
  total: number
}

export interface PipelineState {
  status: 'idle' | 'running' | 'done' | 'error'
  error?: string
  steps: {
    extract: StepStatus
    enrich: StepStatus
    verify: StepStatus
    launch: StepStatus
  }
  engagers: Engager[]
  enriched: EnrichedContact[]
  verified: VerifiedContact[]
  leadsAdded: number
  enrichProgress: Progress
  verifyProgress: Progress
}

export const initialPipelineState: PipelineState = {
  status: 'idle',
  steps: {
    extract: 'pending',
    enrich: 'pending',
    verify: 'pending',
    launch: 'pending',
  },
  engagers: [],
  enriched: [],
  verified: [],
  leadsAdded: 0,
  enrichProgress: { current: 0, total: 0 },
  verifyProgress: { current: 0, total: 0 },
}
