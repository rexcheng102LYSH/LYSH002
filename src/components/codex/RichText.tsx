import React, { useMemo } from 'react';
import { getGlossary, type GlossaryTerm } from '../../codex/glossary';
import type { CodexIndex, CodexTab } from '../../codex/codexIndex';

interface RichTextProps {
  text: string;
  codex: CodexIndex;
  highlightNumbers?: number[];
  onJump?: (tab: CodexTab, id: string) => void;
}

interface TextSegment {
  text: string;
  kind: 'plain' | 'glossary' | 'card' | 'relic' | 'upgraded_num';
  term?: GlossaryTerm;
  refId?: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 百科富文本渲染器：
 * - 自动识别术语（固有/保留/消耗/【子弹】/【狗】/易伤/虚弱/力量/格挡/击昏），悬停展示实时术语释义
 * - 自动识别文案中的【卡牌名】或【遗物名】，点击可跨板块跳转至对应词条
 * - 查看升级版（+）时可将变化数值高亮标绿
 */
export const RichText: React.FC<RichTextProps> = ({
  text,
  codex,
  highlightNumbers,
  onJump,
}) => {
  const segments = useMemo<TextSegment[]>(() => {
    const glossary = getGlossary();
    const aliasToTerm = new Map<string, GlossaryTerm>();
    for (const term of glossary) {
      for (const alias of term.aliases) {
        aliasToTerm.set(alias, term);
      }
    }

    const cardByBracket = new Map<string, string>();
    for (const c of codex.cards) {
      cardByBracket.set(`【${c.def.name}】`, c.id);
    }
    const relicByBracket = new Map<string, string>();
    for (const r of codex.relics) {
      relicByBracket.set(`【${r.def.name}】`, r.id);
    }

    const tokens = [
      ...aliasToTerm.keys(),
      ...cardByBracket.keys(),
      ...relicByBracket.keys(),
    ].sort((a, b) => b.length - a.length);

    if (tokens.length === 0) return [{ text, kind: 'plain' }];

    const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'g');
    const parts = text.split(pattern).filter(Boolean);

    const out: TextSegment[] = [];
    for (const part of parts) {
      const term = aliasToTerm.get(part);
      if (term) {
        out.push({ text: part, kind: 'glossary', term });
        continue;
      }
      const cardId = cardByBracket.get(part);
      if (cardId) {
        out.push({ text: part, kind: 'card', refId: cardId });
        continue;
      }
      const relicId = relicByBracket.get(part);
      if (relicId) {
        out.push({ text: part, kind: 'relic', refId: relicId });
        continue;
      }
      if (highlightNumbers && highlightNumbers.length > 0) {
        const numRegex = /(\d+)/g;
        const sub = part.split(numRegex).filter(Boolean);
        for (const s of sub) {
          const parsed = Number(s);
          if (/^\d+$/.test(s) && highlightNumbers.includes(parsed)) {
            out.push({ text: s, kind: 'upgraded_num' });
          } else {
            out.push({ text: s, kind: 'plain' });
          }
        }
      } else {
        out.push({ text: part, kind: 'plain' });
      }
    }
    return out;
  }, [text, codex, highlightNumbers]);

  return (
    <span className="cdx-richtext">
      {segments.map((seg, i) => {
        if (seg.kind === 'glossary' && seg.term) {
          return (
            <span
              key={i}
              className="cdx-rt-glossary"
              title={`${seg.term.name}（${seg.term.category}）：${seg.term.text}`}
              data-tip={`${seg.term.name}：${seg.term.text}`}
            >
              {seg.text}
            </span>
          );
        }
        if (seg.kind === 'card' && seg.refId && onJump) {
          return (
            <button
              key={i}
              type="button"
              className="cdx-rt-link"
              onClick={(e) => {
                e.stopPropagation();
                onJump('cards', seg.refId!);
              }}
            >
              {seg.text}
            </button>
          );
        }
        if (seg.kind === 'relic' && seg.refId && onJump) {
          return (
            <button
              key={i}
              type="button"
              className="cdx-rt-link"
              onClick={(e) => {
                e.stopPropagation();
                onJump('relics', seg.refId!);
              }}
            >
              {seg.text}
            </button>
          );
        }
        if (seg.kind === 'upgraded_num') {
          return (
            <strong key={i} className="cdx-rt-upgraded">
              {seg.text}
            </strong>
          );
        }
        return <React.Fragment key={i}>{seg.text}</React.Fragment>;
      })}
    </span>
  );
};
