import { Asset } from 'expo-asset';
import { memo, useEffect, useState } from 'react';
import { View } from 'react-native';
import { SvgUri } from 'react-native-svg';
import { RankCrest } from './Crest';

/** Bundled brand mark. Asset loading keeps it available in native builds/offline. */
export const AscensisLogo = memo(function AscensisLogo({ size = 112 }: { size?: number }) {
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const asset = Asset.fromModule(require('@/assets/brand/ascensis-logo.svg'));
    void asset.downloadAsync().then(() => {
      if (active) setUri(asset.localUri ?? asset.uri);
    });
    return () => { active = false; };
  }, []);

  if (!uri) return <RankCrest rankKey="apex_ascendant" size={size} />;
  return (
    <View accessible accessibilityLabel="Ascensis logo" style={{ width: size, height: size }}>
      <SvgUri uri={uri} width={size} height={size} />
    </View>
  );
});
