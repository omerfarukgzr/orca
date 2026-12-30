// Fork (src/custom/tab-bundle): a paired Mac's change to this host's tab groups.
import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { requiredString } from '../rpc-param-primitives'

export const TabBundleEdit = lazyZodSchema(() => {
  const id = requiredString('Missing tab group')
  const tab = requiredString('Missing tab')
  const name = z.string().trim().min(1).max(200)
  // Drawn as a CSS value.
  const color = z.string().regex(/^#[0-9a-f]{6}$/i)
  return z.object({
    edit: z.discriminatedUnion('do', [
      z.object({
        do: z.literal('join'),
        tabs: z.array(tab).min(1).max(200),
        bundle: z.object({ id, name, color }).nullable(),
        place: z.object({ tab, side: z.enum(['left', 'right']) }).optional()
      }),
      z.object({
        do: z.literal('change'),
        bundle: id,
        name: name.optional(),
        color: color.optional()
      }),
      z.object({ do: z.literal('dissolve'), bundle: id })
    ])
  })
})
