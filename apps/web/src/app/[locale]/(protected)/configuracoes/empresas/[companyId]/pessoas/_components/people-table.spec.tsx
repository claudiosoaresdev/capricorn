import { useState } from 'react'

import { act, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Member } from '@/lib/api/types'
import { renderWithProviders } from '@/testing/providers'

import { PeopleTable } from './people-table'

const people: [string, string][] = [
  ['m1', 'Ana Lima'],
  ['m2', 'Bruno Reis'],
  ['m3', 'Carla Dias'],
]
const members: Member[] = people.map(([membershipId, name]) => ({
  membershipId,
  name,
  email: `${membershipId}@x.dev`,
  role: 'member',
  projectIds: [],
  isYou: false,
}))

describe('PeopleTable', () => {
  it('cada linha segue o vínculo (membershipId), não a posição', () => {
    let setList: (list: Member[]) => void = () => undefined
    function Harness() {
      const [list, set] = useState(members)
      setList = set
      return (
        <PeopleTable
          members={list}
          search=""
          roleFilter={null}
          sort="nome"
          rolesFor={() => []}
          canRemove={() => true}
          lockedHint={() => null}
          onRoleChange={vi.fn()}
          onRemove={vi.fn()}
          pendingId={null}
        />
      )
    }
    renderWithProviders(<Harness />)
    const before = screen.getByText('Carla Dias').closest('tr')

    act(() => setList(members.filter((member) => member.membershipId !== 'm1')))

    expect(screen.getByText('Carla Dias').closest('tr')).toBe(before)
  })
})
