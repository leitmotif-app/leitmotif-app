import { RefObject } from 'react'
import { useInteractOutside } from 'react-aria'

export default function useWhenClickedOutside(
  handleMouseEvent: (e: MouseEvent) => void,
  ref: RefObject<HTMLElement | null>,
): void {
  useInteractOutside({
    ref,
    onInteractOutside: (e) => {
      handleMouseEvent(e)
    },
  })
}
