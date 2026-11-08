import { ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { colors } from './theme';

// Mise en forme légère des réponses : **gras**, titres « # », puces « - » / « * » et tableaux « | a | b | ».
// Le reste du Markdown s'affiche tel quel.
const gras = (line: string) =>
  line.split(/\*\*(.+?)\*\*/g).map((part, j) =>
    j % 2 ? (
      <Text key={j} style={{ fontWeight: '700' }}>
        {part}
      </Text>
    ) : (
      part
    ),
  );

const miseEnForme = (line: string) => line.replace(/^#{1,6}\s+(.*)$/, '**$1**').replace(/^(\s*)[-*]\s+/, '$1• ');

const estLigneTableau = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const estSeparateur = (line: string) => /^\s*\|[\s:|-]+\|\s*$/.test(line) && line.includes('-');
const cellules = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

type Bloc = { texte: string[] } | { tableau: string[][] };

// Un tableau = au moins deux lignes « | … | » dont la deuxième est la ligne de séparation « |---|---| ».
function decouper(lines: string[]): Bloc[] {
  const blocs: Bloc[] = [];
  let i = 0;
  while (i < lines.length) {
    if (estLigneTableau(lines[i]) && i + 1 < lines.length && estSeparateur(lines[i + 1])) {
      const rows = [cellules(lines[i])];
      i += 2;
      while (i < lines.length && estLigneTableau(lines[i])) rows.push(cellules(lines[i++]));
      blocs.push({ tableau: rows });
    } else {
      const dernier = blocs[blocs.length - 1];
      if (dernier && 'texte' in dernier) dernier.texte.push(lines[i]);
      else blocs.push({ texte: [lines[i]] });
      i++;
    }
  }
  return blocs;
}

// Largeur d'une colonne selon son texte le plus long, pour que les lignes s'alignent.
const largeur = (rows: string[][], c: number) =>
  Math.min(220, Math.max(70, Math.max(...rows.map((r) => (r[c] ?? '').length)) * 8 + 18));

function Lignes({ lines, style, selectable }: { lines: string[]; style: StyleProp<TextStyle>; selectable?: boolean }) {
  return (
    <Text style={style} selectable={selectable}>
      {lines.map((line, i) => (
        <Text key={i}>
          {i > 0 ? '\n' : ''}
          {gras(miseEnForme(line))}
        </Text>
      ))}
    </Text>
  );
}

export function RichText({ text, style, selectable }: { text: string; style: StyleProp<TextStyle>; selectable?: boolean }) {
  const lines = text.split('\n');
  if (!lines.some(estSeparateur)) return <Lignes lines={lines} style={style} selectable={selectable} />;

  return (
    <View>
      {decouper(lines).map((bloc, i) =>
        'texte' in bloc ? (
          // Les lignes vides autour d'un tableau ne doivent pas ajouter de blanc.
          bloc.texte.join('').trim() === '' ? null : (
            <Lignes key={i} lines={bloc.texte} style={style} selectable={selectable} />
          )
        ) : (
          <ScrollView key={i} horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
            <View style={styles.table}>
              {bloc.tableau.map((row, r) => (
                <View key={r} style={[styles.row, r === 0 && styles.head]}>
                  {row.map((cell, c) => (
                    <Text
                      key={c}
                      style={[style, styles.cell, { width: largeur(bloc.tableau, c) }, r === 0 && { fontWeight: '700' }]}
                      selectable={selectable}
                    >
                      {gras(cell)}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { marginVertical: 6 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.tertiary, borderRadius: 6, overflow: 'hidden' },
  row: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.tertiary },
  head: { backgroundColor: 'rgba(128,128,128,0.15)' },
  cell: { paddingHorizontal: 8, paddingVertical: 5 },
});
