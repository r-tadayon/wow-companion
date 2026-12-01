import React, { useEffect, useState } from 'react';
import { Image, Linking, Pressable, Text, View } from 'react-native';
import { styles } from './styles';
import { buildForeverMapUrl } from './tools';
import { EntityRef, MapCardData } from './types';
import {
  getCachedClassicEntity,
  normalizeQualityName,
  resolveClassicEntity,
} from './wowdb';

const QUALITY_COLORS: Record<string, string> = {
  poor: '#9d9d9d',
  common: '#ffffff',
  uncommon: '#1eff00',
  rare: '#0070dd',
  epic: '#a335ee',
  legendary: '#ff8000',
};

export function getIconUrl(iconSlug: string): string {
  const clean = (iconSlug || 'inv_misc_questionmark').toLowerCase().replace(/[^a-z0-9_]/g, '');
  return `https://wow.zamimg.com/images/wow/icons/medium/${clean || 'inv_misc_questionmark'}.jpg`;
}

type ParsedEntityTag = {
  name: string;
  initialId?: string;
  initialIcon?: string;
  initialQuality?: string;
};

function parseEntityTag(type: 'spell' | 'item', payload: string): ParsedEntityTag {
  const parts = payload.split('|').map((s) => s.trim());
  if (parts.length === 1) {
    return { name: parts[0] || (type === 'spell' ? 'Spell' : 'Item') };
  }
  if (parts.length === 2) {
    const [first, second] = parts;
    if (/^\d+$/.test(first)) {
      return { initialId: first, name: second || (type === 'spell' ? 'Spell' : 'Item') };
    }
    if (
      type === 'item' &&
      ['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary'].includes(second.toLowerCase())
    ) {
      return { name: first || 'Item', initialQuality: second.toLowerCase() };
    }
    return { name: first || second || (type === 'spell' ? 'Spell' : 'Item') };
  }
  // Backward compatibility for [[spell:id|icon|name]] and [[item:id|icon|name|quality]]
  const [id = '0', icon = 'inv_misc_questionmark', name = type === 'spell' ? 'Spell' : 'Item', quality] =
    parts;
  return {
    initialId: id,
    initialIcon: icon,
    name: name || (type === 'spell' ? 'Spell' : 'Item'),
    initialQuality: quality ? quality.toLowerCase() : undefined,
  };
}

export function EntityPill({
  type,
  name,
  initialId,
  initialIcon,
  initialQuality,
  onSelect,
}: {
  type: 'spell' | 'item';
  name: string;
  initialId?: string;
  initialIcon?: string;
  initialQuality?: string;
  onSelect?: (entity: EntityRef) => void;
}) {
  const [resolved, setResolved] = useState<EntityRef>(() => {
    const cached = getCachedClassicEntity(type, name);
    const keepRankName = /\(rank\s*\d+\)/i.test(name);
    return {
      type,
      id: cached?.id || initialId || '0',
      name: keepRankName ? name : cached?.name || name,
      icon: cached?.icon || initialIcon || 'inv_misc_questionmark',
      quality:
        type === 'item'
          ? cached?.quality || (initialQuality ? normalizeQualityName(initialQuality) : undefined)
          : undefined,
    };
  });

  useEffect(() => {
    let cancelled = false;
    const keepRankName = /\(rank\s*\d+\)/i.test(name);
    const syncCached = getCachedClassicEntity(type, name);
    if (syncCached) {
      setResolved({
        type,
        id: syncCached.id,
        name: keepRankName ? name : syncCached.name,
        icon: syncCached.icon,
        quality: type === 'item' ? syncCached.quality : undefined,
      });
      return;
    }

    resolveClassicEntity(type, name).then((res) => {
      if (cancelled || !res) return;
      setResolved({
        type: res.type,
        id: res.id,
        name: keepRankName ? name : res.name,
        icon: res.icon,
        quality: res.type === 'item' ? res.quality : undefined,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [type, name]);

  const qKey = (resolved.quality || '').toLowerCase();
  const qColor = type === 'item' ? QUALITY_COLORS[qKey] || '#60a5fa' : undefined;

  return (
    <Pressable
      style={[styles.entityPill, qColor ? { borderColor: qColor } : undefined]}
      onPress={() => onSelect?.(resolved)}
    >
      <Image
        key={resolved.icon}
        source={{ uri: getIconUrl(resolved.icon) }}
        style={styles.entityIcon}
      />
      <Text style={[styles.entityText, qColor ? { color: qColor } : undefined]}>
        {resolved.name}
      </Text>
    </Pressable>
  );
}

type InlineHandlers = {
  faction?: string;
  onSelectEntity?: (entity: EntityRef) => void;
  onSelectAuction?: (itemName: string) => void;
  onOpenMap?: (map: MapCardData) => void;
};

const NON_ENTITY_LABELS = new Set([
  'auction house',
  'bank',
  'mailbox',
  'guild bank',
  'flight master',
  'flight path',
  'innkeeper',
]);

function renderInline(line: string, keyPrefix: string, handlers: InlineHandlers) {
  const pattern = /(\[\[(?:spell|item|map|ah):[^\]]+\]\]|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const tokens = line.split(pattern);
  return tokens.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('[[ah:') && part.endsWith(']]')) {
      const raw = part.slice(5, -2).trim();
      const [itemName = raw, displayLabel] = raw.split('|').map((s) => s.trim());
      if (!itemName) return null;
      return (
        <Pressable
          key={key}
          style={styles.ahLinkPill}
          onPress={() => handlers.onSelectAuction?.(itemName)}
        >
          <Text style={styles.ahLinkText}>{displayLabel || itemName}</Text>
        </Pressable>
      );
    }
    if (part.startsWith('[[spell:') && part.endsWith(']]')) {
      const parsed = parseEntityTag('spell', part.slice(8, -2));
      if (NON_ENTITY_LABELS.has(parsed.name.toLowerCase())) {
        return <Text key={key} style={styles.mdBold}>{parsed.name}</Text>;
      }
      return (
        <EntityPill
          key={key}
          type="spell"
          name={parsed.name}
          initialId={parsed.initialId}
          initialIcon={parsed.initialIcon}
          onSelect={handlers.onSelectEntity}
        />
      );
    }
    if (part.startsWith('[[item:') && part.endsWith(']]')) {
      const parsed = parseEntityTag('item', part.slice(7, -2));
      if (NON_ENTITY_LABELS.has(parsed.name.toLowerCase())) {
        return <Text key={key} style={styles.mdBold}>{parsed.name}</Text>;
      }
      return (
        <EntityPill
          key={key}
          type="item"
          name={parsed.name}
          initialId={parsed.initialId}
          initialIcon={parsed.initialIcon}
          initialQuality={parsed.initialQuality}
          onSelect={handlers.onSelectEntity}
        />
      );
    }
    if (part.startsWith('[[map:') && part.endsWith(']]')) {
      const [uid = '1453', xs = '50', ys = '50', zone = 'Map', label = 'Pin'] = part.slice(6, -2).split('|');
      const uimapId = Number(uid) || 1453;
      const x = Number(xs) || 50;
      const y = Number(ys) || 50;
      const cleanZone = zone.trim();
      const cleanLabel = label.trim();
      return (
        <Pressable
          key={key}
          style={styles.mapLinkPill}
          onPress={() =>
            handlers.onOpenMap?.({
              zone: cleanZone, uimapId, x, y, label: cleanLabel, pinType: 'quest',
              url: buildForeverMapUrl(uimapId, x, y, cleanLabel, handlers.faction),
            })
          }
        >
          <Text style={styles.mapLinkText}>📍 {cleanZone} ({x}, {y})</Text>
        </Pressable>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <Text key={key} style={styles.mdBold}>{part.slice(2, -2)}</Text>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <Text key={key} style={styles.mdItalic}>{part.slice(1, -1)}</Text>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <Text key={key} style={styles.mdCode}>{part.slice(1, -1)}</Text>;
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      return (
        <Text key={key} style={styles.mdLink} onPress={() => Linking.openURL(linkMatch[2])}>
          {linkMatch[1]}
        </Text>
      );
    }
    return <Text key={key}>{part}</Text>;
  });
}

export function MarkdownText({
  text,
  faction,
  onSelectEntity,
  onSelectAuction,
  onOpenMap,
}: {
  text: string;
  faction?: string;
  onSelectEntity?: (entity: EntityRef) => void;
  onSelectAuction?: (itemName: string) => void;
  onOpenMap?: (map: MapCardData) => void;
}) {
  const handlers: InlineHandlers = { faction, onSelectEntity, onSelectAuction, onOpenMap };
  const blocks = text.split(/(```[\s\S]*?```)/g);
  return (
    <View style={styles.mdBlock}>
      {blocks.map((block, bIdx) => {
        if (!block) return null;
        if (block.startsWith('```') && block.endsWith('```') && block.length >= 6) {
          const code = block.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '');
          return (
            <View key={`code-${bIdx}`} style={styles.mdCodeBlock}>
              <Text style={styles.mdCodeBlockText}>{code}</Text>
            </View>
          );
        }
        return block.split('\n').map((line, lIdx) => {
          const key = `b${bIdx}-l${lIdx}`;
          if (!line.trim()) return <View key={key} style={{ height: 4 }} />;
          if (/^---+$/.test(line.trim())) return <View key={key} style={styles.mdDivider} />;
          const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
          if (headingMatch) {
            return <Text key={key} style={styles.mdHeading}>{renderInline(headingMatch[1], key, handlers)}</Text>;
          }
          const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
          if (bulletMatch) {
            return (
              <View key={key} style={styles.mdListRow}>
                <Text style={styles.mdBullet}>•</Text>
                <Text style={[styles.msgText, styles.flex]}>{renderInline(bulletMatch[1], key, handlers)}</Text>
              </View>
            );
          }
          const numMatch = line.match(/^\s*(\d+\.)\s+(.*)$/);
          if (numMatch) {
            return (
              <View key={key} style={styles.mdListRow}>
                <Text style={styles.mdBullet}>{numMatch[1]}</Text>
                <Text style={[styles.msgText, styles.flex]}>{renderInline(numMatch[2], key, handlers)}</Text>
              </View>
            );
          }
          return <Text key={key} style={styles.msgText}>{renderInline(line, key, handlers)}</Text>;
        });
      })}
    </View>
  );
}
