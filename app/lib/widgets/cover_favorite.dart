import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../providers/comics_providers.dart';
import '../providers/server_provider.dart';
import '../theme.dart';
import '../platform.dart';
import '../utils/user_error.dart';

/// 使用列表的上下文，取消最后一本后卡片会立即卸载。
Future<void> removeCoverFavorite(
  BuildContext context,
  WidgetRef ref,
  int id,
) async {
  final session = ref.read(serverSessionProvider);
  final messenger = ScaffoldMessenger.of(context);

  bool current() =>
      context.mounted && identical(session, ref.read(serverSessionProvider));

  Future<bool> change(bool favorited) async {
    if (!current() || ref.read(favoriteMutationsProvider).comicBusy(id)) {
      return false;
    }
    try {
      await ref
          .read(favoriteMutationsProvider.notifier)
          .setComicFavorite(comicId: id, favorited: favorited);
      return current();
    } catch (error) {
      if (current()) {
        final fallback = favorited ? '撤销失败' : '取消收藏失败';
        final message = userMessageFor(error, fallback: fallback);
        messenger.showSnackBar(SnackBar(content: Text(message)));
      }
      return false;
    }
  }

  if (await change(false) && current()) {
    messenger
      ..removeCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: const Text('已取消收藏'),
          action: SnackBarAction(label: '撤销', onPressed: () => change(true)),
        ),
      );
  }
}

class CoverFavorite extends StatelessWidget {
  const CoverFavorite({super.key, required this.removing, this.onRemove});

  static double hitSize(BuildContext context) =>
      isDesktopAt(MediaQuery.sizeOf(context).width)
      ? 44
      : kMinInteractiveDimension;

  final bool removing;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) {
    final badge = Container(
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.45),
        borderRadius: BorderRadius.circular(kRadiusThumb),
      ),
      child: removing
          ? const SizedBox.square(
              dimension: 16,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: Colors.white,
              ),
            )
          : Icon(Icons.favorite, color: context.appColors.favorite, size: 16),
    );
    final size = hitSize(context);
    final padding = EdgeInsets.only(left: size - 44, bottom: size - 44);
    return Positioned(
      top: 0,
      right: 0,
      width: size,
      height: size,
      child: onRemove == null
          ? Padding(
              padding: padding,
              child: Center(child: badge),
            )
          : IconButton(
              padding: padding,
              tooltip: removing ? '正在取消收藏' : '取消收藏',
              onPressed: removing ? null : onRemove,
              icon: badge,
            ),
    );
  }
}
