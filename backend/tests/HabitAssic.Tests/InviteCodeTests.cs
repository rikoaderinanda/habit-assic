using HabitAssic.Api.Features.Groups;

namespace HabitAssic.Tests;

public class InviteCodeTests
{
    [Fact]
    public void New_codes_have_the_display_format_and_round_trip()
    {
        for (var i = 0; i < 200; i++)
        {
            var code = InviteCodes.New();
            Assert.Matches("^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$", code);
            Assert.Equal(code, InviteCodes.Normalize(code));
        }
    }

    [Theory]
    [InlineData("abcd-efgh", "ABCD-EFGH")]
    [InlineData(" abcd efgh ", "ABCD-EFGH")]
    [InlineData("ABCDEFGH", "ABCD-EFGH")]
    [InlineData("ab-cd-ef-gh", "ABCD-EFGH")]
    public void Normalize_accepts_what_people_type(string typed, string expected) =>
        Assert.Equal(expected, InviteCodes.Normalize(typed));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("ABC-DEFG")]
    [InlineData("ABCD-EFGHI")]
    [InlineData("ABCD_EFGH")]
    [InlineData("ÄBCD-EFGH")]
    public void Normalize_rejects_anything_else(string? typed) =>
        Assert.Null(InviteCodes.Normalize(typed));
}
