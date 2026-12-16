import 'package:flutter/material.dart';

// ---- 圆角令牌（浅/深共用） ----
const kRadiusSmall = 4.0;
const kRadiusThumb = 6.0;
const kRadiusButton = 6.0;
const kRadiusCard = 10.0;
const kRadiusFloat = 12.0;

/// 全 App 共用的 4px 基准间距档位，特殊布局仍可使用语义明确的局部尺寸。
abstract final class AppSpacing {
  static const xxs = 4.0;
  static const xs = 8.0;
  static const sm = 12.0;
  static const md = 16.0;
  static const lg = 24.0;
  static const xl = 32.0;
  static const xxl = 48.0;
}

/// 双套颜色令牌：组件通过 `context.appColors.*` 取色。
@immutable
class AppColors extends ThemeExtension<AppColors> {
  final Color bg;
  final Color surface1;
  final Color surface2;
  final Color border;
  final Color borderStrong;
  final Color accent;
  final Color text1;
  final Color text2;
  final Color favorite;
  final Color star;
  final Color readerBg;
  final Color readerBar;
  final Color navBg;

  const AppColors({
    required this.bg,
    required this.surface1,
    required this.surface2,
    required this.border,
    required this.borderStrong,
    required this.accent,
    required this.text1,
    required this.text2,
    required this.favorite,
    required this.star,
    required this.readerBg,
    required this.readerBar,
    required this.navBg,
  });

  static const dark = AppColors(
    bg: Color(0xFF09090B),
    surface1: Color(0xFF111113),
    surface2: Color(0xFF18181B),
    border: Color(0xFF27272A),
    borderStrong: Color(0xFF3F3F46),
    accent: Color(0xFFFAFAFA),
    text1: Color(0xFFFAFAFA),
    text2: Color(0xFFA1A1AA),
    favorite: Color(0xFFFB7185),
    star: Color(0xFFFACC15),
    readerBg: Colors.black,
    readerBar: Color(0xFF18181B),
    navBg: Color(0xFF09090B),
  );

  static const light = AppColors(
    bg: Color(0xFFF4F4F5),
    surface1: Color(0xFFFAFAFA),
    surface2: Color(0xFFE4E4E7),
    border: Color(0xFFE4E4E7),
    borderStrong: Color(0xFFD4D4D8),
    accent: Color(0xFF18181B),
    text1: Color(0xFF18181B),
    text2: Color(0xFF71717A),
    favorite: Color(0xFFE11D48),
    star: Color(0xFFA16207),
    readerBg: Color(0xFFf6f5f2),
    readerBar: Color(0xFFFFFFFF),
    navBg: Color(0xFFFAFAFA),
  );

  @override
  AppColors copyWith({
    Color? bg,
    Color? surface1,
    Color? surface2,
    Color? border,
    Color? borderStrong,
    Color? accent,
    Color? text1,
    Color? text2,
    Color? favorite,
    Color? star,
    Color? readerBg,
    Color? readerBar,
    Color? navBg,
  }) {
    return AppColors(
      bg: bg ?? this.bg,
      surface1: surface1 ?? this.surface1,
      surface2: surface2 ?? this.surface2,
      border: border ?? this.border,
      borderStrong: borderStrong ?? this.borderStrong,
      accent: accent ?? this.accent,
      text1: text1 ?? this.text1,
      text2: text2 ?? this.text2,
      favorite: favorite ?? this.favorite,
      star: star ?? this.star,
      readerBg: readerBg ?? this.readerBg,
      readerBar: readerBar ?? this.readerBar,
      navBg: navBg ?? this.navBg,
    );
  }

  @override
  AppColors lerp(ThemeExtension<AppColors>? other, double t) {
    if (other is! AppColors) return this;
    return AppColors(
      bg: Color.lerp(bg, other.bg, t)!,
      surface1: Color.lerp(surface1, other.surface1, t)!,
      surface2: Color.lerp(surface2, other.surface2, t)!,
      border: Color.lerp(border, other.border, t)!,
      borderStrong: Color.lerp(borderStrong, other.borderStrong, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      text1: Color.lerp(text1, other.text1, t)!,
      text2: Color.lerp(text2, other.text2, t)!,
      favorite: Color.lerp(favorite, other.favorite, t)!,
      star: Color.lerp(star, other.star, t)!,
      readerBg: Color.lerp(readerBg, other.readerBg, t)!,
      readerBar: Color.lerp(readerBar, other.readerBar, t)!,
      navBg: Color.lerp(navBg, other.navBg, t)!,
    );
  }
}

extension AppColorsContext on BuildContext {
  AppColors get appColors => Theme.of(this).extension<AppColors>()!;
}

/// 全 App 主题：按亮度构建浅/深两套外观。
ThemeData buildAppTheme(Brightness brightness) {
  final c = brightness == Brightness.dark ? AppColors.dark : AppColors.light;
  // 简体中文优先回退栈：Windows 用微软雅黑，Apple 用苹方，其余走思源黑体。
  // 避免系统回退到日文字体或繁体正黑体导致字形"不像简体"。
  const cjkFallback = <String>[
    'Microsoft YaHei',
    'PingFang SC',
    'Noto Sans CJK SC',
    'Source Han Sans SC',
    'sans-serif',
  ];
  final scheme = ColorScheme(
    brightness: brightness,
    primary: c.accent,
    onPrimary: brightness == Brightness.dark
        ? const Color(0xFF18181B)
        : const Color(0xFFFAFAFA),
    secondary: c.accent,
    onSecondary: brightness == Brightness.dark
        ? const Color(0xFF18181B)
        : const Color(0xFFFAFAFA),
    secondaryContainer: c.surface2,
    onSecondaryContainer: c.text1,
    surface: c.bg,
    onSurface: c.text1,
    onSurfaceVariant: c.text2,
    outline: c.border,
    error: brightness == Brightness.dark
        ? const Color(0xFFF87171)
        : const Color(0xFFDC2626),
    onError: brightness == Brightness.dark ? Colors.black : Colors.white,
  );
  final textTheme = TextTheme(
    titleLarge: TextStyle(
      fontSize: 28,
      fontWeight: FontWeight.w600,
      color: c.text1,
      letterSpacing: 0,
      fontFamilyFallback: cjkFallback,
    ),
    titleMedium: TextStyle(
      fontSize: 18,
      fontWeight: FontWeight.w500,
      color: c.text1,
      fontFamilyFallback: cjkFallback,
    ),
    bodyLarge: TextStyle(
      height: 1.5,
      fontSize: 16,
      color: c.text1,
      fontFamilyFallback: cjkFallback,
    ),
    bodyMedium: TextStyle(
      height: 1.5,
      fontSize: 16,
      color: c.text1,
      fontFamilyFallback: cjkFallback,
    ),
    bodySmall: TextStyle(
      height: 1.5,
      fontSize: 14,
      color: c.text2,
      fontFamilyFallback: cjkFallback,
    ),
    labelLarge: TextStyle(
      fontSize: 16,
      fontWeight: FontWeight.w500,
      color: c.text1,
      fontFamilyFallback: cjkFallback,
    ),
    labelMedium: TextStyle(
      fontSize: 14,
      fontWeight: FontWeight.w500,
      color: c.text1,
      fontFamilyFallback: cjkFallback,
    ),
    labelSmall: TextStyle(
      fontSize: 14,
      color: c.text2,
      letterSpacing: 0,
      fontFamilyFallback: cjkFallback,
    ),
  );

  return ThemeData(
    useMaterial3: true,
    fontFamily: cjkFallback.first,
    fontFamilyFallback: cjkFallback,
    brightness: brightness,
    colorScheme: scheme,
    scaffoldBackgroundColor: c.bg,
    textTheme: textTheme,
    extensions: [c],
    appBarTheme: AppBarTheme(
      backgroundColor: c.bg,
      foregroundColor: c.text1,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      iconTheme: IconThemeData(color: c.text1),
      titleTextStyle: TextStyle(
        color: c.text1,
        fontSize: 20,
        fontWeight: FontWeight.w600,
        fontFamilyFallback: cjkFallback,
      ),
      centerTitle: false,
    ),
    cardTheme: CardThemeData(
      color: c.surface1,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusCard),
        side: BorderSide(color: c.border),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: c.navBg,
      indicatorColor: c.surface2,
      elevation: 0,
      height: 80,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontSize: 14,
          fontWeight: states.contains(WidgetState.selected)
              ? FontWeight.w600
              : FontWeight.w400,
          color: states.contains(WidgetState.selected) ? c.text1 : c.text2,
          fontFamilyFallback: cjkFallback,
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected) ? c.text1 : c.text2,
        ),
      ),
    ),
    listTileTheme: ListTileThemeData(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: c.accent,
        foregroundColor: scheme.onPrimary,
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        textStyle: TextStyle(
          fontSize: 16,
          fontWeight: FontWeight.w500,
          fontFamily: cjkFallback.first,
          fontFamilyFallback: cjkFallback,
        ),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(kRadiusButton),
        ),
      ).copyWith(animationDuration: const Duration(milliseconds: 150)),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: c.text1,
        backgroundColor: c.surface2,
        side: BorderSide(color: c.border),
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        textStyle: TextStyle(
          fontSize: 16,
          fontWeight: FontWeight.w500,
          fontFamilyFallback: cjkFallback,
        ),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(kRadiusButton),
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: c.accent,
        textStyle: textTheme.labelLarge,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(kRadiusButton),
        ),
      ),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: c.surface1,
      surfaceTintColor: Colors.transparent,
      elevation: 4,
      textStyle: textTheme.bodyMedium,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusCard),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: c.surface1,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: textTheme.titleMedium,
      contentTextStyle: textTheme.bodyMedium,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusFloat),
        side: BorderSide(color: c.border),
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: c.surface1,
      modalBackgroundColor: c.surface1,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      modalElevation: 0,
      showDragHandle: true,
      dragHandleColor: c.text2.withValues(alpha: 0.35),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(kRadiusFloat)),
      ),
    ),
    drawerTheme: DrawerThemeData(
      backgroundColor: c.surface1,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      shape: const RoundedRectangleBorder(),
    ),
    tooltipTheme: TooltipThemeData(
      decoration: BoxDecoration(
        color: c.text1,
        borderRadius: BorderRadius.circular(kRadiusSmall),
      ),
      textStyle: textTheme.bodySmall?.copyWith(color: c.bg),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: c.surface1,
      hintStyle: TextStyle(color: c.text2),
      contentPadding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
        borderSide: BorderSide(color: c.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
        borderSide: BorderSide(color: c.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
        borderSide: BorderSide(color: c.accent, width: 1.5),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: c.surface2,
      selectedColor: c.surface1,
      side: BorderSide.none,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusSmall),
      ),
      labelStyle: TextStyle(
        color: c.text2,
        fontSize: 14,
        fontFamily: cjkFallback.first,
        fontFamilyFallback: cjkFallback,
      ),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
      showCheckmark: false,
    ),
    switchTheme: SwitchThemeData(
      trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent),
      thumbColor: WidgetStateProperty.resolveWith(
        (states) =>
            states.contains(WidgetState.selected) ? scheme.onPrimary : c.text2,
      ),
    ),
    sliderTheme: SliderThemeData(
      trackHeight: 3,
      activeTrackColor: c.accent,
      inactiveTrackColor: c.border,
      thumbColor: c.accent,
      overlayColor: c.accent.withValues(alpha: 0.12),
      thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6),
      overlayShape: const RoundSliderOverlayShape(overlayRadius: 14),
    ),
    navigationRailTheme: NavigationRailThemeData(
      backgroundColor: c.navBg,
      indicatorColor: c.surface2,
      selectedIconTheme: IconThemeData(color: c.text1),
      unselectedIconTheme: IconThemeData(color: c.text2),
      selectedLabelTextStyle: TextStyle(color: c.text1, fontSize: 14),
      unselectedLabelTextStyle: TextStyle(color: c.text2, fontSize: 14),
      labelType: NavigationRailLabelType.all,
    ),
    bottomNavigationBarTheme: BottomNavigationBarThemeData(
      backgroundColor: c.surface1,
      selectedItemColor: c.accent,
      unselectedItemColor: c.text2,
      type: BottomNavigationBarType.fixed,
      elevation: 0,
    ),
    tabBarTheme: TabBarThemeData(
      labelColor: c.text1,
      unselectedLabelColor: c.text2,
      indicatorColor: c.text1,
      dividerColor: Colors.transparent,
      labelStyle: textTheme.labelLarge,
      unselectedLabelStyle: textTheme.bodyMedium,
    ),
    dividerTheme: DividerThemeData(
      color: c.borderStrong,
      thickness: 1,
      space: 1,
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: c.surface2,
      contentTextStyle: TextStyle(color: c.text1),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
      ),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: c.accent),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(hoverColor: c.accent.withValues(alpha: 0.12)),
    ),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.windows: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.iOS: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.macOS: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.linux: FadeForwardsPageTransitionsBuilder(),
      },
    ),
    scrollbarTheme: ScrollbarThemeData(
      thickness: const WidgetStatePropertyAll(8),
      thumbColor: WidgetStatePropertyAll(c.text2.withValues(alpha: 0.3)),
      radius: const Radius.circular(4),
    ),
    hoverColor: c.accent.withValues(alpha: 0.08),
    splashColor: c.accent.withValues(alpha: 0.12),
    highlightColor: c.accent.withValues(alpha: 0.06),
  );
}
