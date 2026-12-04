import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { genderOptions, type Gender } from '../models/ProfileModel';

interface GenderPickerProps {
  value: Gender | '';
  onChange: (gender: Gender) => void;
}

// Used by Register and Complete Your Profile.
export default function GenderPicker({ value, onChange }: GenderPickerProps) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {genderOptions.map((gender) => {
        const selected = value === gender;

        return (
          <TouchableOpacity
            key={gender}
            activeOpacity={0.8}
            accessibilityRole="radio"
            accessibilityLabel={gender}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(gender)}
            style={[styles.option, selected && styles.optionSelected]}
          >
            <Text style={[styles.text, selected && styles.textSelected]}>
              {gender}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  option: {
    minHeight: 42,
    borderWidth: 1,
    borderColor: '#D9D2F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
  },

  optionSelected: {
    backgroundColor: '#6F4BF2',
    borderColor: '#6F4BF2',
  },

  text: {
    color: '#302849',
    fontSize: 12,
    fontWeight: '700',
  },

  textSelected: {
    color: '#FFFFFF',
  },
});
