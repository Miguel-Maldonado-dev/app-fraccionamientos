import { randomUUID } from 'expo-crypto'

/** UUID v4 (nativo: expo-crypto). */
export const uuid = (): string => randomUUID()
