import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from './theme';

const KEY = 'michelia:consentement-ia';

// Dans les applis, Michel ne part qu'avec l'accord de la personne : ses messages (et ses photos) sont envoyés
// à Anthropic, l'IA qui écrit les réponses. Lecture seule sur le web (le site a sa page de confidentialité).
export async function lireConsentementIA(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === 'oui';
  } catch {
    return false;
  }
}

export async function ecrireConsentementIA(accord: boolean): Promise<void> {
  try {
    if (accord) await AsyncStorage.setItem(KEY, 'oui');
    else await AsyncStorage.removeItem(KEY);
  } catch {
    // sans stockage, la question sera reposée au prochain message
  }
}

type Props = {
  visible: boolean;
  accorde: boolean;
  onAccord: () => void;
  onRetrait: () => void;
  onFermer: () => void;
};

export function ConsentIA({ visible, accorde, onAccord, onRetrait, onFermer }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onFermer}>
      <View style={styles.fond}>
        <View style={styles.carte} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.contenu}>
            <Text style={styles.titre}>Ce que Michel envoie, et à qui</Text>
            <Text style={styles.texte}>
              Michel est une intelligence artificielle. Pour te répondre, ton message, les derniers échanges de la causette
              et, si tu en joins une, ta photo sont envoyés à Anthropic (société américaine, modèle Claude), qui écrit la
              réponse. Pour certaines demandes (un document joint, un fichier à télécharger, les grosses questions des abonnés
              MichelIA+), le texte part chez DeepSeek (société chinoise, traitement hors de l'Union européenne). Si tu es
              connecté, ton prénom part aussi, avec tout ce que tu écris toi-même. Ton e-mail et ton numéro de téléphone
              ne sont pas envoyés, sauf si tu les écris dans un message.
            </Text>
            <Text style={styles.texte}>
              Les photos sont réduites sur ton téléphone, envoyées pour la réponse puis oubliées. Les causettes sont
              gardées sur ton téléphone et, si tu as un compte, sur ton compte MichelIA. Rien n'est vendu ni utilisé pour
              de la publicité.
            </Text>
            <Text style={styles.texte}>
              Ne dis pas à Michel des choses que tu ne veux pas partager. Tu peux retirer ton accord quand tu veux, depuis
              le lien « Données et IA » en bas du chat.
            </Text>
            <Text
              style={styles.lien}
              onPress={() => Linking.openURL('https://michel.beer/confidentialite.html')}
              accessibilityRole="link"
            >
              Lire la politique de confidentialité
            </Text>
          </ScrollView>
          <View style={styles.boutons}>
            {accorde ? (
              <>
                <Pressable onPress={onRetrait} style={({ pressed }) => [styles.bouton, styles.secondaire, pressed && styles.appui]}>
                  <Text style={styles.texteSecondaire}>Retirer mon accord</Text>
                </Pressable>
                <Pressable onPress={onFermer} style={({ pressed }) => [styles.bouton, pressed && styles.appui]}>
                  <Text style={styles.texteBouton}>Fermer</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable onPress={onFermer} style={({ pressed }) => [styles.bouton, styles.secondaire, pressed && styles.appui]}>
                  <Text style={styles.texteSecondaire}>Pas maintenant</Text>
                </Pressable>
                <Pressable onPress={onAccord} style={({ pressed }) => [styles.bouton, pressed && styles.appui]}>
                  <Text style={styles.texteBouton}>J'accepte</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fond: { flex: 1, backgroundColor: 'rgba(40, 24, 12, 0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  carte: { width: '100%', maxWidth: 480, maxHeight: '85%', backgroundColor: colors.surface, borderRadius: 16, padding: 18, gap: 14 },
  contenu: { gap: 12 },
  titre: { color: colors.text, fontSize: 18, fontWeight: '700' },
  texte: { color: colors.text, fontSize: 14, lineHeight: 20 },
  lien: { color: colors.tertiary, fontSize: 14, textDecorationLine: 'underline' },
  boutons: { flexDirection: 'row', gap: 10 },
  bouton: { flex: 1, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  secondaire: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.accent },
  texteBouton: { color: colors.onAccent, fontSize: 15, fontWeight: '700' },
  texteSecondaire: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  appui: { opacity: 0.6 },
});
