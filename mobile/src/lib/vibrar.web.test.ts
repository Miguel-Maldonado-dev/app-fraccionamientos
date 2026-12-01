import * as Haptics from 'expo-haptics'
import { vibrarApertura } from './vibrar.web'

test('en web no vibra', () => {
  vibrarApertura()
  expect(Haptics.impactAsync).not.toHaveBeenCalled()
})
