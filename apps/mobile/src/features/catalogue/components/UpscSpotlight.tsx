import { StyleSheet, View } from 'react-native';
import type { Exam } from '@/lib/catalogue/types';
import { Button, Icon, Text } from '@/ui/primitives';
import { colors, radius, space } from '@/ui/tokens';

/** UPSC is the owner's main focus, so it gets a navy spotlight above the other exams. */
export function findUpscExam(exams: Exam[]): Exam | undefined {
  return exams.find((e) => /\bupsc\b/i.test(e.category) || /\bupsc\b/i.test(e.shortName));
}

/**
 * Opens the UPSC exam once it is in the catalogue; until then it says the tests are on
 * their way rather than linking to an empty page.
 */
export function UpscSpotlight({ exams, onOpen }: { exams: Exam[]; onOpen: (id: string) => void }) {
  const exam = findUpscExam(exams);
  return (
    <View style={styles.card} accessible={!exam} accessibilityLabel={exam ? undefined : 'UPSC Civil Services. Tests coming soon.'}>
      <View style={styles.tag}>
        <Icon name="star-outline" size={12} color={colors.onAccent} />
        <Text variant="caption" style={{ color: colors.onAccent }}>
          Our main focus
        </Text>
      </View>
      <Text variant="display" tone="inverse">
        UPSC Civil Services
      </Text>
      <Text variant="bodySmall" tone="inverseSecondary">
        Prelims mock tests for GS Paper I and CSAT, written to the official pattern and reviewed before they go live.
      </Text>
      {exam ? (
        <Button label="See UPSC tests" variant="accent" icon="arrow-forward" iconPosition="trailing" fullWidth onPress={() => onOpen(exam.id)} />
      ) : (
        <View style={styles.soon}>
          <Icon name="time-outline" size={14} color={colors.onInverseSecondary} />
          <Text variant="caption" tone="inverseSecondary">
            First UPSC tests coming soon
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.inverse, borderRadius: radius.xl, padding: space.xl, gap: space.md },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
  },
  soon: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
