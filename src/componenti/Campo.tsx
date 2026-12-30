import { useId, type ComponentProps } from 'react'

type Campo = { etichetta: string; nota?: string } & ComponentProps<'input'>

export function Campo({ etichetta, nota, ...input }: Campo) {
  const id = useId()
  return (
    <div className="campo">
      <label htmlFor={id}>{etichetta}</label>
      <input id={id} aria-describedby={nota ? `${id}-nota` : undefined} {...input} />
      {nota && <small id={`${id}-nota`}>{nota}</small>}
    </div>
  )
}
