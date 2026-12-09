import { roomSizeStatement } from '@/components/proposal/print/proposalPackAuthority';
import { activeLengthList } from '@/components/utils/activeLengthText';
console.log('DBG', JSON.stringify(roomSizeStatement({ dimensions: { length_m: 7, width_m: 5, height_m: 2.6 } })), JSON.stringify(activeLengthList([7, 5, 2.6])));