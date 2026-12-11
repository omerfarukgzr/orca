import { nativeTheme, type NativeImage } from 'electron'
import {
  composeTrayAttentionIcon,
  tintTrayTemplateForAttention
} from '../../main/tray/tray-attention-icon'

/** Orca's own attention look (system-tray.ts applyTrayImage): literal glyph + amber dot, else the template. */
export function menuBarImage(base: NativeImage, attention: boolean): NativeImage {
  if (!attention) {
    base.setTemplateImage(true)
    return base
  }
  try {
    const light = nativeTheme.shouldUseDarkColors
    const image = composeTrayAttentionIcon(tintTrayTemplateForAttention(base, light))
    if (base.getScaleFactors().includes(2)) {
      const retina = composeTrayAttentionIcon(tintTrayTemplateForAttention(base, light, 2))
      image.addRepresentation({ scaleFactor: 2, dataURL: retina.toDataURL() })
    }
    image.setTemplateImage(false)
    return image
  } catch (error) {
    console.warn('[custom-menubar] attention icon failed; showing plain icon', error)
    base.setTemplateImage(true)
    return base
  }
}
