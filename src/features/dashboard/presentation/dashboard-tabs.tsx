/**
 * Bottom tabs of the main menu: home, guide and information.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, Tabs } from 'expo-router';
import type { ComponentProps, ReactElement } from 'react';
import { StyleSheet } from 'react-native';

import { colors } from '../../../core/theme';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const TABS: readonly { readonly name: string; readonly title: string; readonly icon: IconName }[] =
  [
    { name: 'index', title: 'Inicio', icon: 'home-outline' },
    { name: 'guia', title: 'Guía', icon: 'script-text-outline' },
    { name: 'informacion', title: 'Información', icon: 'information-outline' },
  ];

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 0,
  },
  tabLabel: {
    fontSize: 11,
  },
});

export const DashboardTabs = (): ReactElement => (
  <>
    <Stack.Screen options={{ statusBarStyle: 'dark' }} />
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.authVersion,
        tabBarInactiveTintColor: colors.authText,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabLabel,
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
              <MaterialCommunityIcons
                name={tab.icon}
                size={size}
                color={focused ? colors.authVersion : colors.authText}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  </>
);
