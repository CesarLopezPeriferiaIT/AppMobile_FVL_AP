/**
 * Bottom tabs of the main menu: home, guide and information.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, Tabs } from 'expo-router';
import type { ComponentProps, ReactElement } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { colors, designTokens } from '../../../core/theme';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const TABS: readonly { readonly name: string; readonly title: string; readonly icon: IconName }[] =
  [
    { name: 'index', title: 'Inicio', icon: 'home-outline' },
    { name: 'guia', title: 'Guía', icon: 'script-text-outline' },
    { name: 'informacion', title: 'Información', icon: 'information-outline' },
  ];

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: Platform.OS === 'android' ? colors.background : colors.surface,
    borderTopLeftRadius: designTokens.radius.card,
    borderTopRightRadius: designTokens.radius.card,
    borderTopWidth: 0,
    minHeight: 64,
  },
  tabLabel: {
    fontSize: designTokens.typography.labelSize,
    fontFamily: designTokens.typography.body,
  },
  iconSlot: {
    minWidth: 48,
    minHeight: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  iconSlotSelected: {
    backgroundColor: colors.selectedSurface,
  },
});

export const DashboardTabs = (): ReactElement => (
  <>
    <Stack.Screen options={{ statusBarStyle: 'dark' }} />
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabLabel,
        tabBarItemStyle: { minHeight: 48 },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarAccessibilityLabel: tab.title,
            tabBarIcon: ({ focused, size }) => (
              <View
                style={[
                  styles.iconSlot,
                  focused && Platform.OS === 'android' && styles.iconSlotSelected,
                ]}
              >
                <MaterialCommunityIcons
                  name={tab.icon}
                  size={size}
                  color={focused ? colors.primary : colors.muted}
                />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  </>
);
