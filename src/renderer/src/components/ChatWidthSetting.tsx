import { useState } from 'react'
import { t } from '@shared/i18n'
import { Select } from './Select'
import { applyChatWidth, readChatWidth, type ChatWidth } from '../state/chatWidth'

/**
 * Settings › Chat width: how much of a wide window the chat takes, its cards,
 * docks and composer with it (state/chatWidth.ts). Kept on this computer.
 */
export function ChatWidthSetting() {
  const [width, setWidth] = useState(readChatWidth)
  return (
    <>
      <dt data-setting="main.chatWidth">{t('Chat width')}</dt>
      <dd>
        <Select
          segments
          value={width}
          onChange={picked => {
            applyChatWidth(picked as ChatWidth)
            setWidth(picked as ChatWidth)
          }}
          aria-label={t('Chat width')}
        >
          <option value="comfortable">{t('Comfortable')}</option>
          <option value="wide">{t('Wide')}</option>
          <option value="full">{t('Full width')}</option>
        </Select>
        <p className="meta">{t('How much of a wide window the chat uses. Comfortable keeps lines easiest to read.')}</p>
      </dd>
    </>
  )
}
