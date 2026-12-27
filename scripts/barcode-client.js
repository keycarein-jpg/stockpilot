// Bundled separately and loaded only if native detection is unavailable.
// ZXing JS, Apache-2.0. Frames stay on the device.
import { BinaryBitmap, RGBLuminanceSource, HybridBinarizer, MultiFormatOneDReader,
  BarcodeFormat, DecodeHintType } from '@zxing/library';
const hints=new Map([[DecodeHintType.POSSIBLE_FORMATS,[
  BarcodeFormat.CODE_128,BarcodeFormat.EAN_13,BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,BarcodeFormat.UPC_E,BarcodeFormat.CODE_39,BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,BarcodeFormat.CODABAR
]]]);
const reader=new MultiFormatOneDReader(hints);
globalThis.stockPilotReadCode=function(pixels,width,height){
 const grey=new Uint8ClampedArray(width*height);
 for(let i=0,j=0;i<grey.length;i++,j+=4)grey[i]=(pixels[j]+pixels[j+1]*2+pixels[j+2])>>2;
 const image=new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(grey,width,height)));
 try{return reader.decode(image,hints).getText()}catch{return ''}
};
