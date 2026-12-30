import { useId, type ComponentProps, type ReactNode } from 'react'

type Comuni = { id: string; 'aria-describedby': string | undefined }
type Campo = {
  etichetta: string
  nota?: string
  /** Per un campo diverso da input: riceve gli attributi che lo legano all'etichetta. */
  children?: (comuni: Comuni) => ReactNode
} & Omit<ComponentProps<'input'>, 'children'>

export function Campo({ etichetta, nota, children, ...input }: Campo) {
  const id = useId()
  const comuni = { id, 'aria-describedby': nota ? `${id}-nota` : undefined }
  return (
    <div className="campo">
      <label htmlFor={id}>{etichetta}</label>
      {children ? children(comuni) : <input {...comuni} {...input} />}
      {nota && <small id={`${id}-nota`}>{nota}</small>}
    </div>
  )
}
