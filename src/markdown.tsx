import React from 'react';
import { Image, Linking, Pressable, Text, View } from 'react-native';
import { styles } from './styles';
import { buildForeverMapUrl } from './tools';
import { EntityRef, MapCardData } from './types';

const QUALITY_COLORS: Record<string, string> = {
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

type InlineHandlers = {
  faction?: string;
  onSelectEntity?: (entity: EntityRef) => void;
  onOpenMap?: (map: MapCardData) => void;
};

function renderInline(line: string, keyPrefix: string, handlers: InlineHandlers) {
  const pattern = /(\[\[(?:spell|item|map):[^\]]+\]\]|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const tokens = line.split(pattern);
  return tokens.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('[[spell:') && part.endsWith(']]')) {
      const [id = '0', icon = 'inv_misc_questionmark', name = 'Spell'] = part.slice(8, -2).split('|');
      return (
        <Pressable
          key={key}
          style={styles.entityPill}
          onPress={() => handlers.onSelectEntity?.({ type: 'spell', id: id.trim(), name: name.trim(), icon: icon.trim() })}
        >
          <Image source={{ uri: getIconUrl(icon) }} style={styles.entityIcon} />
          <Text style={styles.entityText}>{name.trim()}</Text>
        </Pressable>
      );
    }
    if (part.startsWith('[[item:') && part.endsWith(']]')) {
      const [id = '0', icon = 'inv_misc_questionmark', name = 'Item', quality = 'rare'] = part.slice(7, -2).split('|');
      const qKey = quality.trim().toLowerCase();
      const qColor = QUALITY_COLORS[qKey] || '#60a5fa';
      return (
        <Pressable
          key={key}
          style={[styles.entityPill, { borderColor: qColor }]}
          onPress={() => handlers.onSelectEntity?.({ type: 'item', id: id.trim(), name: name.trim(), icon: icon.trim(), quality: qKey })}
        >
          <Image source={{ uri: getIconUrl(icon) }} style={styles.entityIcon} />
          <Text style={[styles.entityText, { color: qColor }]}>{name.trim()}</Text>
        </Pressable>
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
  onOpenMap,
}: {
  text: string;
  faction?: string;
  onSelectEntity?: (entity: EntityRef) => void;
  onOpenMap?: (map: MapCardData) => void;
}) {
  const handlers: InlineHandlers = { faction, onSelectEntity, onOpenMap };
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
