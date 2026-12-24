// Nome que o metro.config.js resolve para o AsyncStorage real; só lib/syncedStorage.ts deve usar.
declare module 'raw-async-storage' {
  import AsyncStorage from '@react-native-async-storage/async-storage';
  export default AsyncStorage;
}
