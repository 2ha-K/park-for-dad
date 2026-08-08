'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'

export function FatherLetter({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [content, setContent] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!open || content) return
    const controller = new AbortController()
    fetch('/documents/letter.txt', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('LETTER_NOT_FOUND')
        return response.text()
      })
      .then((letter) => setContent(letter.trim()))
      .catch((error) => {
        if (error instanceof Error && error.name === 'AbortError') return
        setFailed(true)
      })
    return () => controller.abort()
  }, [content, open])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [open])

  if (!open) return null

  return (
    <div className="letter-modal" role="dialog" aria-modal="true" aria-labelledby="father-letter-title">
      <article className="letter-paper">
        <button className="letter-close" type="button" onClick={onClose} aria-label="關閉信件" autoFocus>×</button>
        <header className="letter-heading">
          <span className="letter-kicker">A LETTER FOR DAD · 08/08</span>
          <h2 id="father-letter-title">給爸爸的一封信</h2>
          <span className="letter-rule" aria-hidden="true" />
        </header>

        <div className="letter-layout">
          <div className="letter-copy" aria-live="polite">
            {failed ? '信件暫時沒有載入成功，請關閉後再試一次。' : content || '正在拆開信封…'}
          </div>
          <div className="letter-illustration" aria-hidden="true">
            <Image src="/icons/letter-dog-transparent.png" alt="" width={270} height={233} priority />
          </div>
        </div>

        <footer className="letter-signoff">
          <span>父親節快樂</span>
          <b>with love.</b>
        </footer>
      </article>
    </div>
  )
}
