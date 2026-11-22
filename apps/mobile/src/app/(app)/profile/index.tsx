import { Redirect } from 'expo-router';

/** Your profile now lives in the Profile tab; old links land there. */
export default function MyProfile() {
  return <Redirect href="/character" />;
}
