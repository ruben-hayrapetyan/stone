import { clipboard, dialog, nativeImage, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { writeFile } from 'node:fs/promises'
import { pictureInAddress } from '@shared/data-pictures'

/**
 * Copy Picture and Save Picture As… for a picture a block drew, whose address holds it, as VS Code and Jupyter offer
 * them. A right-click on one opened no menu, or the editor's editing items alone (decision 688). A kind the system
 * cannot copy as a picture, as SVG, is offered for saving only.
 */
export function pictureItems(address: string, win: BrowserWindow | null): MenuItemConstructorOptions[] {
  const picture = pictureInAddress(address)
  if (!picture) return []
  const image = nativeImage.createFromDataURL(address)
  const items: MenuItemConstructorOptions[] = []
  if (!image.isEmpty()) items.push({ label: 'Copy Picture', click: () => clipboard.writeImage(image) })
  items.push({ label: 'Save Picture As…', click: () => void savePicture(picture, win) })
  return items
}

async function savePicture(picture: { base64: string; extension: string }, win: BrowserWindow | null): Promise<void> {
  const options = { title: 'Save Picture', defaultPath: `picture.${picture.extension}` }
  const { canceled, filePath } = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
  if (canceled || !filePath) return
  try {
    await writeFile(filePath, Buffer.from(picture.base64, 'base64'))
  } catch (error) {
    dialog.showErrorBox('The picture could not be saved', (error as Error).message)
  }
}
