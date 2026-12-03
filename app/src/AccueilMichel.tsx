import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, serif } from './theme';

const KEY = 'michelia:accueil-vu';

// Dans les applis, la toute première ouverture présente Michel : qui il est, ce qu'il fait et les règles
// qu'il se tient. Une seule fois par appareil ; le web a sa page d'accueil.
export function AccueilMichel() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((vu) => !vu && setVisible(true))
      .catch(() => undefined);
  }, []);

  function fermer() {
    setVisible(false);
    AsyncStorage.setItem(KEY, 'oui').catch(() => undefined);
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={fermer}>
      <View style={styles.fond}>
        <View style={styles.carte} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.contenu}>
            <Image source={require('../assets/brand/michel-portrait.png')} style={styles.portrait} accessibilityLabel="Michel" />
            <Text style={styles.titre}>Salut, c'est Michel</Text>
            <Text style={styles.texte}>
              Un vieux du Gers, râleur mais serviable, qui sait un peu de tout. Je suis une intelligence artificielle : pas un
              vrai humain, et je peux me tromper.
            </Text>
            <Text style={styles.sous}>Ce que je fais pour toi</Text>
            <Text style={styles.texte}>
              Je rédige et je reformule tes messages, je t'explique un courrier, je résume un texte, je te cause de la météo,
              de la cuisine ou de la vie, et le matin, si tu veux, je te sors mon dicton du jour.
            </Text>
            <Text style={styles.sous}>Mes règles</Text>
            <Text style={styles.texte}>
              • Je cause comme chez nous, avec mes expressions et mes coups de gueule.{'\n'}
              • Je ne me moque jamais de l'origine, de la religion, du handicap, de l'orientation ni du physique de personne.{'\n'}
              • Pas de contenu sexuel, et je ne pousse jamais à boire.{'\n'}
              • Les tons plus crus sont réservés aux adultes inscrits qui l'ont demandé, et jamais dans les applis.
            </Text>
            <Text style={styles.petit}>Michel n'est pas un médecin, un avocat ni un conseiller financier.</Text>
          </ScrollView>
          <Pressable onPress={fermer} style={({ pressed }) => [styles.bouton, pressed && styles.appui]} accessibilityRole="button">
            <Text style={styles.texteBouton}>Causer avec Michel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fond: { flex: 1, backgroundColor: 'rgba(40, 24, 12, 0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  carte: { width: '100%', maxWidth: 480, maxHeight: '88%', backgroundColor: colors.surface, borderRadius: 16, padding: 18, gap: 14 },
  contenu: { gap: 10, alignItems: 'stretch' },
  portrait: { width: 88, height: 88, borderRadius: 44, alignSelf: 'center' },
  titre: { color: colors.text, fontSize: 22, fontWeight: '700', textAlign: 'center', fontFamily: serif },
  sous: { color: colors.accent, fontSize: 14, fontWeight: '700', marginTop: 4 },
  texte: { color: colors.text, fontSize: 14, lineHeight: 21 },
  petit: { color: colors.secondary, fontSize: 12, lineHeight: 17, marginTop: 4 },
  bouton: { height: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  texteBouton: { color: colors.onAccent, fontSize: 15, fontWeight: '700' },
  appui: { opacity: 0.6 },
});
