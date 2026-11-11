import { Notice, Screen } from '@/components/ui';

export default function AppearanceHidden() {
  return (
    <Screen title="Profile customization" back>
      <Notice title="Customization is hidden">Ascensis currently uses your profile photo and earned progression. Appearance traits and titles are not editable here.</Notice>
    </Screen>
  );
}
