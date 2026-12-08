import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'scriptpubkeyType',
  standalone: false,
})
export class ScriptpubkeyTypePipe implements PipeTransform {

  transform(value: string): string {
    switch (value) {
      case 'fee':
        return $localize`Transaction fee`;
      case 'p2pk':
        return 'P2PK';
      case 'op_return':
        return 'OP_RETURN';
      case 'v2_p2mr':
        return 'V2_P2MR';
      default:
        return value.toUpperCase();
    }
  }

}
