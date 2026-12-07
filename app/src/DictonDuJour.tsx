import { useEffect, useState } from 'react';
import { AppState, Image, StyleSheet, Text, View } from 'react-native';
import { supabase } from './supabase';
import { colors, serif } from './theme';

type Dicton = { kind: 'dicton' | 'coup_de_gueule'; text: string };

// Le dicton (ou le coup de gueule) du jour de Michel, écrit chaque matin : celui qui part aussi en notification.
// Rien ne s'affiche tant qu'il n'est pas écrit ou si la lecture échoue.
export function DictonDuJour() {
  const [dicton, setDicton] = useState<Dicton | null>(null);

  useEffect(() => {
    let actif = true;
    let essai: ReturnType<typeof setTimeout> | undefined;

    // Relit le dicton : au montage, au retour au premier plan, et toutes les 10 min tant qu'il n'est pas écrit
    // (ou si le jour a changé). Rien ne s'affiche si la lecture échoue.
    function charger() {
      if (essai) clearTimeout(essai);
      supabase
        .rpc('dicton_du_jour')
        .then(({ data, error }) => {
          if (!actif) return;
          const ligne = Array.isArray(data) ? data[0] : data;
          if (!error && ligne && typeof ligne.text === 'string' && ligne.text.trim()) {
            setDicton({ kind: ligne.kind === 'coup_de_gueule' ? 'coup_de_gueule' : 'dicton', text: ligne.text.trim() });
          } else {
            // Pas encore écrit aujourd'hui : on ne garde pas celui de la veille et on réessaie plus tard.
            setDicton(null);
            essai = setTimeout(charger, 10 * 60 * 1000);
          }
        })
        .then(undefined, () => {
          if (actif) essai = setTimeout(charger, 10 * 60 * 1000);
        });
    }

    charger();
    const abonnement = AppState.addEventListener('change', (etat) => {
      if (etat === 'active') charger();
    });
    return () => {
      actif = false;
      if (essai) clearTimeout(essai);
      abonnement.remove();
    };
  }, []);

  if (!dicton) return null;
  return (
    <View style={styles.card} accessibilityLabel="Le dicton du jour de Michel">
      <Image source={require('../assets/brand/michel-portrait.png')} style={styles.avatar} accessibilityLabel="Michel" />
      <View style={styles.texts}>
        <Text style={styles.titre}>{dicton.kind === 'coup_de_gueule' ? 'Le coup de gueule du jour' : 'Le dicton du jour'}</Text>
        <Text style={styles.texte}>{dicton.text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '92%',
    maxWidth: 700,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    marginTop: 8,
    borderRadius: 16,
    backgroundColor: colors.accentSoft,
  },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  texts: { flex: 1, gap: 4 },
  titre: { color: colors.accent, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  texte: { color: colors.text, fontSize: 15, lineHeight: 21, fontFamily: serif, fontStyle: 'italic' },
});
