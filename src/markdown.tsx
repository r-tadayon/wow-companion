import React from 'react';
import { Linking, Text, View } from 'react-native';
import { styles } from './styles';

function renderInline(line: string, keyPrefix: string) {
  const tokens = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;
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
export function MarkdownText({ text }: { text: string }) {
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
          const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
          if (headingMatch) {
            return <Text key={key} style={styles.mdHeading}>{renderInline(headingMatch[1], key)}</Text>;
          }
          const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
          if (bulletMatch) {
            return (
              <View key={key} style={styles.mdListRow}>
                <Text style={styles.mdBullet}>•</Text>
                <Text style={[styles.msgText, styles.flex]}>{renderInline(bulletMatch[1], key)}</Text>
              </View>
            );
          }
          const numMatch = line.match(/^\s*(\d+\.)\s+(.*)$/);
          if (numMatch) {
            return (
              <View key={key} style={styles.mdListRow}>
                <Text style={styles.mdBullet}>{numMatch[1]}</Text>
                <Text style={[styles.msgText, styles.flex]}>{renderInline(numMatch[2], key)}</Text>
              </View>
            );
          }
          return <Text key={key} style={styles.msgText}>{renderInline(line, key)}</Text>;
        });
      })}
    </View>
  );
}
