/**
 * Bottom tabs of the main menu: home, guide and information.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, Tabs } from 'expo-router';
import type { ComponentProps, ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../../core/theme';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const TABS: readonly { readonly name: string; readonly title: string; readonly icon: IconName }[] =
  [
    { name: 'index', title: 'Inicio', icon: 'home-outline' },
    { name: 'guia', title: 'Guía', icon: 'file-document-outline' },
    { name: 'informacion', title: 'Información', icon: 'information-outline' },
  ];

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: designTokens.radius.inner,
    borderTopRightRadius: designTokens.radius.inner,
    borderTopWidth: designTokens.border.none,
    elevation: designTokens.elevation.bar,
  },
  tabLabel: {
    fontSize: designTokens.typography.tabSize,
    fontFamily: designTokens.typography.body,
  },
  iconSlot: {
    minWidth: designTokens.control.minHeight,
    minHeight: designTokens.control.tabIcon,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export const DashboardTabs = (): ReactElement => {
  const { bottom } = useSafeAreaInsets();
  // Con altura fija, el navegador no suma el espacio de los botones o gestos del celular.
  const tabBarStyle = [styles.tabBar, { height: designTokens.control.tabBar + bottom }];
  return (
    <>
      <Stack.Screen options={{ statusBarStyle: 'dark' }} />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.text,
          tabBarStyle,
          tabBarLabelStyle: styles.tabLabel,
          tabBarItemStyle: { minHeight: designTokens.control.minHeight },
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
                <View style={styles.iconSlot}>
                  <MaterialCommunityIcons
                    name={tab.icon}
                    size={size}
                    color={focused ? colors.primary : colors.text}
                  />
                </View>
              ),
            }}
          />
        ))}
      </Tabs>
    </>
  );
};
