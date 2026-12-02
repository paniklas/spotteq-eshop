import { createClient } from 'next-sanity'
import { apiVersion, dataset, projectId } from '../env'

export const backendClient = createClient({
  projectId,
  dataset,
  apiVersion,
  useCdn: false,
  token: process.env.SANITY_API_TOKEN,
  // Explicit, not left to the API version: before 2025-02-19 a token-authenticated
  // query defaults to "raw" and returns drafts too. A lookup by field (userInfo by
  // userId) then picked a Studio draft, an order was saved referencing
  // drafts.userInfo.*, and Studio could no longer publish that profile.
  perspective: 'published',
})
