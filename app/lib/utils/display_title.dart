// 仅还原标题里的常见转义字符，保留原始数据用于检索、复制与持久化。
final _entity = RegExp(
  r'&(#\d{1,10}|#[xX][\da-fA-F]{1,8}|amp|quot|apos|lt|gt|nbsp);',
);

String displayTitle(String raw) {
  if (!raw.contains('&')) return raw;
  return raw.replaceAllMapped(_entity, (match) {
    final name = match[1]!;
    const symbols = {
      'amp': '&',
      'quot': '"',
      'apos': "'",
      'lt': '<',
      'gt': '>',
      'nbsp': '\u00a0',
    };
    if (symbols.containsKey(name)) return symbols[name]!;
    final hex = name[1].toLowerCase() == 'x';
    final code = int.tryParse(
      name.substring(hex ? 2 : 1),
      radix: hex ? 16 : 10,
    );
    if (code == null ||
        code < 32 ||
        code > 0x10ffff ||
        (code >= 0xd800 && code <= 0xdfff)) {
      return match[0]!;
    }
    return String.fromCharCode(code);
  });
}
