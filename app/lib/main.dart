import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'platform.dart';
import 'providers/comics_providers.dart';
import 'providers/update_provider.dart';
import 'providers/server_provider.dart';
import 'providers/settings_provider.dart';
import 'screens/home_screen.dart';
import 'screens/mine_screen.dart';
import 'screens/settings_screen.dart';
import 'theme.dart';
import 'tray/close_to_tray.dart';
import 'widgets/pressable.dart';
import 'widgets/page_heading.dart';
import 'widgets/reading_lists.dart';
import 'widgets/window_title_bar.dart';
import 'widgets/app_update_gate.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await setupCloseToTray();
  final readerPreferences = await loadReaderPreferences();
  final themeMode = await loadThemeMode();
  final closeToTray = await loadCloseToTray();
  final serverUrl = await loadServerUrl();
  runApp(
    ProviderScope(
      overrides: [
        readerPreferencesProvider.overrideWith(
          () => ReaderPreferencesNotifier(initial: readerPreferences),
        ),
        themeModeProvider.overrideWith(
          () => ThemeModeNotifier(initial: themeMode),
        ),
        closeToTrayProvider.overrideWith(
          () => CloseToTrayNotifier(initial: closeToTray),
        ),
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: serverUrl),
        ),
      ],
      child: const ComicApp(),
    ),
  );
}

final _navigatorKey = GlobalKey<NavigatorState>();

class ComicApp extends ConsumerWidget {
  const ComicApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final themeMode = ref.watch(themeModeProvider);
    return MaterialApp(
      title: 'Comic',
      debugShowCheckedModeBanner: false,
      navigatorKey: _navigatorKey,
      theme: buildAppTheme(Brightness.light),
      darkTheme: buildAppTheme(Brightness.dark),
      themeMode: themeMode,
      builder: (context, child) {
        final content = isWindowsPlatform
            ? Column(
                children: [
                  const WindowTitleBar(),
                  Expanded(child: AppUpdateGate(child: child!)),
                ],
              )
            : AppUpdateGate(child: child!);
        return Listener(
          behavior: HitTestBehavior.translucent,
          // 鼠标侧键（后退键）触发页面返回
          onPointerDown: (event) {
            final update = ref.read(appUpdateProvider);
            if (!update.required &&
                !update.startupPending &&
                !(update.available && !update.dismissed) &&
                event.buttons & kBackMouseButton != 0) {
              _navigatorKey.currentState?.maybePop();
            }
          },
          child: kReleaseMode
              ? content
              : Stack(
                  fit: StackFit.expand,
                  children: [
                    content,
                    Positioned.fill(
                      child: IgnorePointer(
                        child: SafeArea(
                          child: Banner(
                            message: 'DEVELOP',
                            location: BannerLocation.topStart,
                            color: context.appColors.accent,
                            textStyle: TextStyle(
                              color: Theme.of(context).colorScheme.onPrimary,
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                              height: 1,
                            ),
                            child: const SizedBox.expand(),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
        );
      },
      home: const _AdaptiveShell(),
    );
  }
}

/// 按窗口宽度选择桌面壳或手机壳，窗口尺寸变化时自动切换。
class _AdaptiveShell extends StatelessWidget {
  const _AdaptiveShell();

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.of(context).size.width;
    return isDesktopAt(width) ? const DesktopShell() : const MobileShell();
  }
}

/// 手机壳：底部"首页 / 我的"两个 tab。
class MobileShell extends ConsumerStatefulWidget {
  const MobileShell({super.key});

  @override
  ConsumerState<MobileShell> createState() => _MobileShellState();
}

class _MobileShellState extends ConsumerState<MobileShell> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    ref.listen(libraryNavigationProvider, (_, _) => setState(() => _index = 0));
    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: const [HomeScreen(), MineScreen()],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.menu_book_outlined),
            selectedIcon: Icon(Icons.menu_book),
            label: '首页',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: '我的',
          ),
        ],
      ),
    );
  }
}

/// 桌面壳：左侧边栏（首页/最近阅读/收藏/收藏作者）+ 内容区。
class DesktopShell extends ConsumerStatefulWidget {
  const DesktopShell({super.key});

  @override
  ConsumerState<DesktopShell> createState() => _DesktopShellState();
}

class _DesktopShellState extends ConsumerState<DesktopShell>
    with SingleTickerProviderStateMixin {
  int _index = 0;
  late final AnimationController _transition = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 220),
    value: 1,
  );

  @override
  void dispose() {
    _transition.dispose();
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) _transition.value = 1;
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(libraryNavigationProvider, (_, _) => setState(() => _index = 0));
    return Scaffold(
      body: Row(
        children: [
          _DesktopSidebar(
            selectedIndex: _index,
            onSelect: (i) {
              if (_index != i) {
                setState(() => _index = i);
                if (MediaQuery.disableAnimationsOf(context)) {
                  _transition.value = 1;
                } else {
                  _transition.forward(from: 0);
                }
              }
              // 切换侧栏入口时后台刷新对应列表
              switch (i) {
                case 1:
                  ref.invalidate(recentReadingProvider);
                  break;
                case 2:
                  ref.invalidate(favoritesProvider);
                  break;
                case 3:
                  ref.invalidate(favoriteAuthorsProvider);
                  break;
              }
            },
          ),
          Expanded(
            child: AnimatedBuilder(
              animation: _transition,
              builder: (context, child) {
                final value = Curves.easeOutCubic.transform(_transition.value);
                return Opacity(
                  opacity: value,
                  child: Transform.translate(
                    offset: Offset(0, 6 * (1 - value)),
                    child: child,
                  ),
                );
              },
              child: IndexedStack(
                index: _index,
                children: [
                  const HomeScreen(),
                  const _PageScaffold(
                    title: '最近阅读',
                    subtitle: '回到你上次看到的故事',
                    child: RecentReadingList(),
                  ),
                  const _PageScaffold(
                    title: '我的收藏',
                    subtitle: '喜欢的漫画，随时回来阅读',
                    child: FavoritesList(),
                  ),
                  const _PageScaffold(
                    title: '收藏作者',
                    subtitle: '发现喜欢的作者的更多作品',
                    child: FavoriteAuthorsList(),
                  ),
                  const SettingsScreen(),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 主侧栏导航项（不含底部固定的"设置"）。
const _mainNavItems = [
  (icon: Icons.menu_book_outlined, selectedIcon: Icons.menu_book, label: '首页'),
  (icon: Icons.history, selectedIcon: Icons.history, label: '最近阅读'),
  (icon: Icons.favorite_border, selectedIcon: Icons.favorite, label: '收藏'),
  (icon: Icons.star_border, selectedIcon: Icons.star, label: '收藏作者'),
];

/// 桌面左侧导航：图标+文字列表式，选中强调色淡底，悬停浅底，"设置"固定底部。
class _DesktopSidebar extends StatelessWidget {
  final int selectedIndex;
  final ValueChanged<int> onSelect;

  const _DesktopSidebar({required this.selectedIndex, required this.onSelect});

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return Container(
      width: 216,
      decoration: BoxDecoration(
        color: c.navBg,
        border: Border(right: BorderSide(color: c.border)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.md,
              AppSpacing.lg,
              AppSpacing.md,
              AppSpacing.lg,
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(AppSpacing.xs),
                  decoration: BoxDecoration(
                    color: c.accent,
                    borderRadius: BorderRadius.circular(kRadiusButton),
                  ),
                  child: Icon(
                    Icons.auto_stories_rounded,
                    color: Theme.of(context).colorScheme.onPrimary,
                    size: 22,
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '漫画',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: c.text1,
                          fontSize: 22,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      Text(
                        '私人漫画书库',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: c.text2, fontSize: 14),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
              children: [
                for (var i = 0; i < _mainNavItems.length; i++) ...[
                  if (i == 0 || i == 1)
                    Padding(
                      padding: EdgeInsets.fromLTRB(
                        AppSpacing.xs,
                        i == 0 ? 0 : AppSpacing.lg,
                        AppSpacing.xs,
                        AppSpacing.xs,
                      ),
                      child: Text(
                        i == 0 ? '浏览' : '我的书库',
                        style: TextStyle(
                          color: c.text2,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          letterSpacing: 1,
                        ),
                      ),
                    ),
                  const SizedBox(height: AppSpacing.xxs),
                  _SideNavItem(
                    icon: _mainNavItems[i].icon,
                    selectedIcon: _mainNavItems[i].selectedIcon,
                    label: _mainNavItems[i].label,
                    selected: selectedIndex == i,
                    onTap: () => onSelect(i),
                  ),
                ],
              ],
            ),
          ),
          const Divider(height: 1, indent: 12, endIndent: 12),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.xs,
              AppSpacing.xxs,
              AppSpacing.xs,
              AppSpacing.xs,
            ),
            child: _SideNavItem(
              icon: Icons.settings_outlined,
              selectedIcon: Icons.settings,
              label: '设置',
              selected: selectedIndex == _mainNavItems.length,
              onTap: () => onSelect(_mainNavItems.length),
            ),
          ),
        ],
      ),
    );
  }
}

class _SideNavItem extends StatefulWidget {
  final IconData icon;
  final IconData selectedIcon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _SideNavItem({
    required this.icon,
    required this.selectedIcon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  State<_SideNavItem> createState() => _SideNavItemState();
}

class _SideNavItemState extends State<_SideNavItem> {
  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final selected = widget.selected;
    final fg = selected ? c.text1 : c.text2;
    return Semantics(
      button: true,
      selected: selected,
      child: Pressable(
        onTap: widget.onTap,
        hoverColor: selected
            ? Colors.transparent
            : c.text1.withValues(alpha: 0.05),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOut,
          decoration: BoxDecoration(
            color: selected ? c.surface2 : Colors.transparent,
            borderRadius: BorderRadius.circular(kRadiusButton),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.xs,
              vertical: AppSpacing.xs,
            ),
            child: Row(
              children: [
                Icon(
                  selected ? widget.selectedIcon : widget.icon,
                  size: 20,
                  color: fg,
                ),
                const SizedBox(width: AppSpacing.xs),
                Expanded(
                  child: Text(
                    widget.label,
                    style: TextStyle(
                      color: fg,
                      fontSize: 16,
                      fontWeight: selected ? FontWeight.w500 : FontWeight.w400,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _PageScaffold extends StatelessWidget {
  final String title;
  final String subtitle;
  final Widget child;
  const _PageScaffold({
    required this.title,
    required this.subtitle,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.lg,
              AppSpacing.lg,
              AppSpacing.md,
            ),
            child: PageHeading(title: title, subtitle: subtitle),
          ),
          Expanded(child: child),
        ],
      ),
    );
  }
}
